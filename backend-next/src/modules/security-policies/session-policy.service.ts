import { Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { PrismaService } from '../../core/prisma/prisma.service';
import type {
  AuthenticationPolicy,
  GlobalRole,
} from '../../generated/prisma/client';

export interface SessionSnapshot {
  id: string;
  userId: string;
  createdAt: Date;
  lastActiveAt: Date;
  mfaVerified: boolean;
}

export type SessionEndReason =
  | 'ACCOUNT_MISSING'
  | 'ACCOUNT_DELETED'
  | 'ACCOUNT_SUSPENDED'
  | 'SESSION_REVOKED'
  | 'IDLE_TIMEOUT'
  | 'ABSOLUTE_TIMEOUT';

export type SessionVerdict =
  | {
      active: true;
      principal: Principal;
      mfaRequired: boolean;
      factors: { totp: boolean; passkeys: number };
    }
  | { active: false; reason: SessionEndReason };

/**
 * Decides whether a session may still be used, from the live database row. The
 * copy cached in Redis is never trusted for role, suspension, deletion or
 * revocation, so those changes apply to the very next request.
 */
@Injectable()
export class SessionPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  /** Fails closed: without its policy row, a role cannot sign in. */
  forRole(role: GlobalRole): Promise<AuthenticationPolicy> {
    return this.prisma.db.authenticationPolicy.findUniqueOrThrow({
      where: { role },
    });
  }

  async evaluate(
    session: SessionSnapshot,
    now = new Date(),
  ): Promise<SessionVerdict> {
    const user = await this.prisma.unscoped.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        banned: true,
        banExpires: true,
        deletedAt: true,
        twoFactorEnabled: true,
        _count: { select: { passkeys: true } },
        sessions: {
          where: { id: session.id },
          select: { reauthenticatedAt: true },
        },
      },
    });
    if (!user) return { active: false, reason: 'ACCOUNT_MISSING' };
    if (user.deletedAt) return { active: false, reason: 'ACCOUNT_DELETED' };
    if (user.banned && (!user.banExpires || user.banExpires > now)) {
      return { active: false, reason: 'ACCOUNT_SUSPENDED' };
    }

    // A concurrent activity update may write a revoked session back to Redis.
    if (user.sessions.length === 0) {
      return { active: false, reason: 'SESSION_REVOKED' };
    }

    const policy = await this.forRole(user.role);
    const idleMs = now.getTime() - session.lastActiveAt.getTime();
    if (idleMs > policy.idleTimeoutMinutes * 60_000) {
      return { active: false, reason: 'IDLE_TIMEOUT' };
    }
    // Already in expires_at, but the policy may have been tightened since.
    const ageMs = now.getTime() - session.createdAt.getTime();
    if (ageMs > policy.sessionMaxMinutes * 60_000) {
      return { active: false, reason: 'ABSOLUTE_TIMEOUT' };
    }

    const factors = {
      totp: user.twoFactorEnabled,
      passkeys: user._count.passkeys,
    };
    return {
      active: true,
      mfaRequired: policy.mfaRequired,
      factors,
      principal: {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
        sessionId: session.id,
        authenticatedAt:
          user.sessions[0].reauthenticatedAt ?? session.createdAt,
        mfaVerified: session.mfaVerified,
        mfaStatus:
          session.mfaVerified || !policy.mfaRequired
            ? 'satisfied'
            : factors.totp || factors.passkeys > 0
              ? 'step_up_required'
              : 'enrollment_required',
      },
    };
  }
}
