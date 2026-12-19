import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Principal } from '../../../common/context/request-context';
import { AppError } from '../../../common/errors/app-error';
import { ErrorCode } from '../../../common/errors/error-codes';
import { AppConfig } from '../../../config/app-config';
import { FRESH_SESSION_SECONDS } from '../auth.constants';
import { AuthService } from '../auth.service';
import { ALLOW_PENDING_MFA, FRESH_SESSION, IS_PUBLIC } from '../decorators';

const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);

const forbidden = (code: ErrorCode, message: string): AppError =>
  new AppError(code, message, HttpStatus.FORBIDDEN);

/** Global: every route needs a valid session unless marked @Public(). */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly trustedOrigins: ReadonlySet<string>;

  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    config: AppConfig,
  ) {
    this.trustedOrigins = new Set(
      config.get('TRUSTED_ORIGINS', { infer: true }),
    );
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const has = (key: string): boolean =>
      this.reflector.getAllAndOverride<boolean | undefined>(key, [
        context.getHandler(),
        context.getClass(),
      ]) === true;
    if (has(IS_PUBLIC)) return true;

    const req = context.switchToHttp().getRequest<Request>();
    this.assertTrustedOrigin(req);

    const authenticated = await this.auth.authenticate(req);
    const { principal } = req.context;
    if (!authenticated || !principal) {
      throw new AppError(
        ErrorCode.UNAUTHORIZED,
        'Authentication is required.',
        HttpStatus.UNAUTHORIZED,
      );
    }
    if (!has(ALLOW_PENDING_MFA)) this.assertMfa(principal);
    if (has(FRESH_SESSION)) this.assertFresh(principal);
    return true;
  }

  /** CSRF: a cookie-authenticated write must come from a trusted origin. */
  private assertTrustedOrigin(req: Request): void {
    if (SAFE_METHODS.has(req.method)) return;
    const origin = req.get('origin');
    if (origin && this.trustedOrigins.has(origin)) return;
    throw forbidden(
      ErrorCode.CSRF_ORIGIN_REJECTED,
      'The request origin is not trusted.',
    );
  }

  private assertMfa({ mfaStatus }: Principal): void {
    if (mfaStatus === 'enrollment_required') {
      throw forbidden(
        ErrorCode.MFA_ENROLLMENT_REQUIRED,
        'Set up a second factor to continue.',
      );
    }
    if (mfaStatus === 'step_up_required') {
      throw forbidden(
        ErrorCode.MFA_STEP_UP_REQUIRED,
        'Sign in with your second factor to continue.',
      );
    }
  }

  private assertFresh({ sessionCreatedAt }: Principal): void {
    const ageMs = Date.now() - sessionCreatedAt.getTime();
    if (ageMs > FRESH_SESSION_SECONDS * 1000) {
      throw forbidden(
        ErrorCode.SESSION_NOT_FRESH,
        'Sign in again to confirm this action.',
      );
    }
  }
}
