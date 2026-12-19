import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { AuthService } from '../../core/auth/auth.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { SessionPolicyService } from '../security-policies/session-policy.service';
import { userNotFound } from '../users/users.errors';
import { SESSION_VIEW, type SessionDto } from './dto/session.responses';

/** Sessions of the caller, and of anyone for an ADMIN. */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly policies: SessionPolicyService,
  ) {}

  /** Only those that still work under the current policy of the role. */
  async list(caller: Principal, userId: string): Promise<SessionDto[]> {
    const user = await this.prisma.db.user.findUnique({
      where: { id: userId },
      select: { role: true },
    });
    if (!user) throw userNotFound();
    const policy = await this.policies.forRole(user.role);
    const now = Date.now();
    const sessions = await this.prisma.unscoped.session.findMany({
      where: {
        userId,
        expiresAt: { gt: new Date(now) },
        createdAt: { gt: new Date(now - policy.sessionMaxMinutes * 60_000) },
        lastActiveAt: {
          gt: new Date(now - policy.idleTimeoutMinutes * 60_000),
        },
      },
      select: SESSION_VIEW,
      orderBy: { lastActiveAt: 'desc' },
    });
    return sessions.map((session) => ({
      ...session,
      current: session.id === caller.sessionId,
    }));
  }

  async revoke(userId: string, sessionId: string): Promise<void> {
    const revoked = await this.end({ userId, id: sessionId });
    if (revoked > 0) return;
    throw new AppError(
      ErrorCode.SESSION_NOT_FOUND,
      'Session not found.',
      HttpStatus.NOT_FOUND,
    );
  }

  revokeOthers({ userId, sessionId }: Principal): Promise<number> {
    return this.end({ userId, id: { not: sessionId } });
  }

  async revokeAll(userId: string): Promise<number> {
    const revoked = await this.end({ userId });
    // Also refuses a sign-in that was being written at the same time.
    await this.auth.revokeUserSessions(userId);
    return revoked;
  }

  private end(where: Prisma.SessionWhereInput): Promise<number> {
    return this.prisma.unscoped.$transaction(async (tx) => {
      const sessions = await tx.session.findMany({ where });
      for (const { id, userId, token } of sessions) {
        await this.auth.revokeSession(tx, token);
        await this.audit.record(
          {
            action: AuditAction.SESSION_REVOKED,
            resourceType: 'session',
            resourceId: id,
            targetUserId: userId,
          },
          tx,
        );
      }
      return sessions.length;
    });
  }
}
