import { Injectable } from '@nestjs/common';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import type { Request, Response } from 'express';
import { AppConfig } from '../../config/app-config';
import { AuditService } from '../../modules/audit/audit.service';
import { SessionPolicyService } from '../../modules/security-policies/session-policy.service';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';
import { type Auth, createAuth } from './auth.config';
import { LoginLockoutService } from './login-lockout.service';

/** Owns the Better Auth instance and the few operations Nest code needs. */
@Injectable()
export class AuthService {
  readonly auth: Auth;
  readonly handler: (req: Request, res: Response) => Promise<void>;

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

  /** Ends every session of a user, in Redis and in PostgreSQL. */
  async revokeUserSessions(userId: string): Promise<void> {
    const { internalAdapter } = await this.auth.$context;
    await internalAdapter.deleteUserSessions(userId);
  }
}
