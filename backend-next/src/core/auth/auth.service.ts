import { runWithAdapter } from '@better-auth/core/context';
import { Injectable } from '@nestjs/common';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import type { Request, Response } from 'express';
import { AppConfig } from '../../config/app-config';
import type { GlobalRole, Prisma, User } from '../../generated/prisma/client';
import { AuditService } from '../../modules/audit/audit.service';
import { SessionPolicyService } from '../../modules/security-policies/session-policy.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { type Auth, createAuth } from './auth.config';
import { RESET_PASSWORD_PATH } from './auth.constants';
import { LoginLockoutService } from './login-lockout.service';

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
    prisma: PrismaService,
    redis: RedisService,
    mail: MailService,
    audit: AuditService,
    policies: SessionPolicyService,
    lockout: LoginLockoutService,
  ) {
    this.auth = createAuth({
      config,
      prisma,
      redis: redis.client,
      mail,
      audit,
      policies,
      lockout,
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

  async hashPassword(password: string): Promise<string> {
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
