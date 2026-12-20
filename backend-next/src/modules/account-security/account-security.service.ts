import { HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { AuthService } from '../../core/auth/auth.service';
import { freshUntil } from '../../core/auth/freshness';
import {
  LoginLockoutService,
  type PasswordAttempt,
} from '../../core/auth/login-lockout.service';
import { verifyPassword } from '../../core/auth/password-hasher';
import { lockRow } from '../../core/prisma/lock';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditOutcome } from '../../generated/prisma/enums';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import {
  securityAlerts,
  SecurityAlertsService,
} from '../notifications/security-alerts.service';
import { SessionPolicyService } from '../security-policies/session-policy.service';
import { cannotModifySelf, userNotFound } from '../users/users.errors';
import type {
  AccountSecurityDto,
  ReauthenticateDto,
} from './dto/account-security.dto';

@Injectable()
export class AccountSecurityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly lockout: LoginLockoutService,
    private readonly audit: AuditService,
    private readonly policies: SessionPolicyService,
    private readonly alerts: SecurityAlertsService,
  ) {}

  async overview(principal: Principal): Promise<AccountSecurityDto> {
    const { userId, role, authenticatedAt } = principal;
    const { twoFactorEnabled, passkeys } =
      await this.prisma.db.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          twoFactorEnabled: true,
          passkeys: {
            select: { id: true, name: true, createdAt: true },
            orderBy: { createdAt: 'asc' },
          },
        },
      });
    const { mfaRequired } = await this.policies.forRole(role);
    return {
      mfaRequired,
      totpEnabled: twoFactorEnabled,
      recoveryCodesLeft: twoFactorEnabled
        ? await this.auth.recoveryCodesLeft(userId)
        : null,
      passkeys,
      freshUntil: freshUntil(authenticatedAt),
    };
  }

  /**
   * Confirms who is behind an open session, with the password or a code of the
   * authenticator app: the sign-in has already asked for every factor. Failures
   * count towards the same lockout as sign-ins.
   */
  async reauthenticate(
    req: Request,
    principal: Principal,
    { password, code }: ReauthenticateDto,
  ): Promise<Date> {
    const { userId, email, sessionId } = principal;
    const user = await this.prisma.db.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        twoFactorEnabled: true,
        accounts: {
          where: { providerId: 'credential' },
          select: { password: true },
        },
        _count: { select: { passkeys: true } },
      },
    });
    if (!user.twoFactorEnabled && user._count.passkeys > 0) {
      throw new AppError(
        ErrorCode.PASSKEY_REQUIRED,
        'Sign in again with your passkey.',
        HttpStatus.CONFLICT,
      );
    }

    const attempt = await this.lockout.begin(email);
    if (!attempt) {
      throw new AppError(
        ErrorCode.ACCOUNT_TEMPORARILY_LOCKED,
        'Too many failed attempts. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const hash = user.accounts[0]?.password;
    // Validated: there is at least one. Whatever is given has to be right.
    const proven =
      (password == null ||
        (!!hash && (await verifyPassword({ hash, password })))) &&
      (code == null ||
        (user.twoFactorEnabled &&
          (await this.auth.verifyTotp(req, userId, code))));
    if (!proven) await this.refuse(principal, attempt);

    await this.lockout.reset(email);
    const now = new Date();
    await this.prisma.unscoped.$transaction(async (tx) => {
      await tx.session.update({
        where: { id: sessionId },
        data: { reauthenticatedAt: now },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: AuditAction.REAUTHENTICATED,
          resourceType: 'session',
          resourceId: sessionId,
        },
        tx,
      );
    });
    return freshUntil(now);
  }

  /**
   * For someone who lost every factor. The password stays; with a role that
   * requires MFA, the next sign-in leads straight to a new enrolment.
   */
  async resetMfa(actor: Principal, userId: string): Promise<void> {
    if (actor.userId === userId) throw cannotModifySelf();
    const owner = await this.prisma.unscoped.$transaction(async (tx) => {
      await lockRow(tx, 'users', userId);
      const user = await tx.user.findFirst({
        where: { id: userId, deletedAt: null },
        select: { twoFactorEnabled: true, name: true, email: true },
      });
      if (!user) throw userNotFound();
      // Lifts the last factor protection of the database for this transaction.
      await tx.$queryRaw`SELECT set_config('vunlera.mfa_reset', 'on', true)`;
      await tx.twoFactor.deleteMany({ where: { userId } });
      const passkeys = await tx.passkey.deleteMany({ where: { userId } });
      await this.auth.updateUser(tx, userId, { twoFactorEnabled: false });
      await this.audit.record(
        {
          action: AuditAction.MFA_RESET,
          resourceType: 'user',
          resourceId: userId,
          targetUserId: userId,
          metadata: {
            authenticatorApp: user.twoFactorEnabled,
            passkeys: passkeys.count,
          },
        },
        tx,
      );
      await this.alerts.record(
        tx,
        userId,
        securityAlerts.mfaReset,
        actor.userId,
      );
      return user;
    });
    this.alerts.mail(owner, securityAlerts.mfaReset);
    await this.auth.revokeVerifications(userId);
    await this.auth.revokeUserSessions(userId);
  }

  private async refuse(
    { userId, sessionId }: Principal,
    { last }: PasswordAttempt,
  ): Promise<never> {
    const event = {
      outcome: AuditOutcome.FAILURE,
      resourceType: 'session' as const,
      resourceId: sessionId,
      targetUserId: userId,
    };
    await this.audit.observe({
      ...event,
      action: AuditAction.REAUTHENTICATION_FAILED,
    });
    if (last) {
      await this.audit.observe({
        ...event,
        outcome: AuditOutcome.DENIED,
        action: AuditAction.ACCOUNT_LOCKED,
      });
      await this.alerts.raise({ id: userId }, securityAlerts.accountLocked);
    }
    throw new AppError(
      ErrorCode.REAUTHENTICATION_FAILED,
      'The password or the code is wrong, or the code was already used.',
      HttpStatus.FORBIDDEN,
    );
  }
}
