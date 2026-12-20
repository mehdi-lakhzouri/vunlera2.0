import { runWithAdapter } from '@better-auth/core/context';
import { Injectable } from '@nestjs/common';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { isAPIError } from 'better-auth/api';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import type { Request, Response } from 'express';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { AppConfig } from '../../config/app-config';
import type { GlobalRole, Prisma, User } from '../../generated/prisma/client';
import { AuditService } from '../../modules/audit/audit.service';
import { SecurityAlertsService } from '../../modules/notifications/security-alerts.service';
import { SessionPolicyService } from '../../modules/security-policies/session-policy.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { type Auth, createAuth } from './auth.config';
import { RESET_PASSWORD_PATH } from './auth.constants';
import {
  BreachedPasswordService,
  PASSWORD_COMPROMISED_MESSAGE,
} from './breached-password.service';
import { LoginLockoutService } from './login-lockout.service';
import { claimTotpCode } from './totp-replay';
import { revokeVerifications } from './trusted-devices';

export interface NewUser {
  email: string;
  firstName: string;
  lastName: string;
  role: GlobalRole;
  passwordHash: string;
}

export type UserUpdate = Partial<
  Pick<
    User,
    | 'name'
    | 'firstName'
    | 'lastName'
    | 'phone'
    | 'role'
    | 'twoFactorEnabled'
    | 'banned'
    | 'banReason'
    | 'banExpires'
  >
>;

type InternalAdapter = Awaited<Auth['$context']>['internalAdapter'];

/** Owns the Better Auth instance and the few operations Nest code needs. */
@Injectable()
export class AuthService {
  readonly auth: Auth;
  readonly handler: (req: Request, res: Response) => Promise<void>;
  private readonly resetPasswordUrl: string;

  constructor(
    config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    mail: MailService,
    audit: AuditService,
    policies: SessionPolicyService,
    lockout: LoginLockoutService,
    private readonly breached: BreachedPasswordService,
    alerts: SecurityAlertsService,
  ) {
    this.auth = createAuth({
      config,
      prisma,
      redis: redis.client,
      mail,
      audit,
      policies,
      lockout,
      breached,
      alerts,
    });
    this.handler = toNodeHandler(this.auth);
    this.resetPasswordUrl =
      config.get('FRONTEND_URL', { infer: true }) + RESET_PASSWORD_PATH;
  }

  /**
   * True when the request carries a usable session. The security plugin
   * validates it and publishes the caller as `req.context.principal`.
   */
  async authenticate(req: Request): Promise<boolean> {
    const session = await this.auth.api.getSession({
      headers: fromNodeHeaders(req.headers),
    });
    return session !== null;
  }

  /** Refuses a password known from a breach, as Better Auth's routes do. */
  async hashNewPassword(password: string): Promise<string> {
    if (await this.breached.isBreached(password)) {
      throw new AppError(
        ErrorCode.PASSWORD_COMPROMISED,
        PASSWORD_COMPROMISED_MESSAGE,
      );
    }
    const { password: hasher } = await this.auth.$context;
    return hasher.hash(password);
  }

  /**
   * Creates a password account through Better Auth, inside the caller's
   * transaction. The caller must have verified the e-mail address.
   */
  async createVerifiedUser(
    tx: Prisma.TransactionClient,
    { passwordHash, ...profile }: NewUser,
  ): Promise<{ id: string }> {
    return this.withinTransaction(tx, async (internalAdapter) => {
      const user = await internalAdapter.createUser(
        {
          ...profile,
          name: `${profile.firstName} ${profile.lastName}`,
          emailVerified: true,
        },
        { method: 'admin' },
      );
      await internalAdapter.linkAccount({
        userId: user.id,
        accountId: user.id,
        providerId: 'credential',
        password: passwordHash,
      });
      return user;
    });
  }

  /**
   * Updates an account through Better Auth, inside the caller's transaction, so
   * that its hooks run and the user copy cached beside the sessions follows.
   */
  async updateUser(
    tx: Prisma.TransactionClient,
    userId: string,
    data: UserUpdate,
  ): Promise<void> {
    await this.withinTransaction(tx, (internalAdapter) =>
      internalAdapter.updateUser(userId, data),
    );
  }

  /** E-mails a reset link. Nobody else ever sees or chooses the password. */
  async sendPasswordReset(email: string): Promise<void> {
    await this.auth.api.requestPasswordReset({
      body: { email, redirectTo: this.resetPasswordUrl },
    });
  }

  /** Ends one session, inside the caller's transaction. */
  async revokeSession(
    tx: Prisma.TransactionClient,
    token: string,
  ): Promise<void> {
    await this.withinTransaction(tx, (internalAdapter) =>
      internalAdapter.deleteSession(token),
    );
  }

  /** Trusted devices, reset links and half-done sign-ins of a user. */
  async revokeVerifications(userId: string): Promise<void> {
    const { prisma, redis } = this;
    await revokeVerifications({ prisma, redis: redis.client }, userId);
  }

  /** Checks a code of the caller's authenticator app. It works once. */
  async verifyTotp(
    req: Request,
    userId: string,
    code: string,
  ): Promise<boolean> {
    try {
      await this.auth.api.verifyTOTP({
        headers: fromNodeHeaders(req.headers),
        body: { code },
      });
    } catch (error) {
      if (isAPIError(error) && error.statusCode === 401) return false;
      throw error;
    }
    return claimTotpCode(this.redis.client, userId, code);
  }

  async recoveryCodesLeft(userId: string): Promise<number> {
    const { backupCodes } = await this.auth.api.viewBackupCodes({
      body: { userId },
    });
    return backupCodes.length;
  }

  /** Ends every session of a user, in Redis and in PostgreSQL. */
  async revokeUserSessions(userId: string): Promise<void> {
    const { internalAdapter } = await this.auth.$context;
    await internalAdapter.deleteUserSessions(userId);
  }

  private async withinTransaction<T>(
    tx: Prisma.TransactionClient,
    work: (internalAdapter: InternalAdapter) => Promise<T>,
  ): Promise<T> {
    const { internalAdapter, options } = await this.auth.$context;
    const adapter = prismaAdapter(tx, { provider: 'postgresql' })(options);
    return runWithAdapter(adapter, () => work(internalAdapter));
  }
}
