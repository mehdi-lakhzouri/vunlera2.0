import type { BetterAuthPlugin } from 'better-auth';
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
  isAPIError,
} from 'better-auth/api';
import {
  getRequestContext,
  type Principal,
} from '../../../common/context/request-context';
import { ErrorCode } from '../../../common/errors/error-codes';
import { AuditOutcome } from '../../../generated/prisma/enums';
import { AuditAction } from '../../../modules/audit/audit.constants';
import type { AuditService } from '../../../modules/audit/audit.service';
import type {
  SessionPolicyService,
  SessionSnapshot,
} from '../../../modules/security-policies/session-policy.service';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  ACTIVITY_WRITE_INTERVAL_MS,
  FRESH_SESSION_SECONDS,
} from '../auth.constants';
import type { LoginLockoutService } from '../login-lockout.service';

export interface SecurityPluginDeps {
  prisma: PrismaService;
  audit: AuditService;
  policies: SessionPolicyService;
  lockout: LoginLockoutService;
}

const SECOND_FACTOR_PATHS: ReadonlySet<string> = new Set([
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
]);

const SIGN_IN_PATHS: ReadonlySet<string> = new Set([
  '/sign-in/email',
  '/passkey/verify-authentication',
  ...SECOND_FACTOR_PATHS,
]);

/** Usable without a session, or while the second factor is still pending. */
const OPEN_PATHS: ReadonlySet<string> = new Set([
  ...SIGN_IN_PATHS,
  '/passkey/generate-authenticate-options',
  '/sign-out',
  '/get-session',
  '/request-password-reset',
  '/reset-password',
  '/reset-password/:token',
  '/verify-email',
  '/send-verification-email',
  '/ok',
  '/error',
]);

/** What a user without any second factor needs in order to enrol one. */
const ENROLMENT_PATHS: ReadonlySet<string> = new Set([
  '/two-factor/enable',
  '/two-factor/get-totp-uri',
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
  '/passkey/list-user-passkeys',
]);

/** Also usable once signed in. Their own rules are in `before`. */
const SIGNED_IN_PATHS: ReadonlySet<string> = new Set([
  '/change-password',
  '/change-email',
  '/two-factor/disable',
  '/two-factor/generate-backup-codes',
  '/passkey/update-passkey',
  '/passkey/delete-passkey',
]);

/**
 * Better Auth's routes are closed by default, like Nest's: an endpoint that an
 * upgrade or a plugin adds answers 404 until it is listed above. Accounts,
 * roles and sessions have their own controllers, which audit in the same
 * transaction.
 */
const isOffered = (path: string): boolean =>
  OPEN_PATHS.has(path) ||
  ENROLMENT_PATHS.has(path) ||
  SIGNED_IN_PATHS.has(path);

/** Critical: the sign-in must be recent. */
const FRESH_SESSION_PATHS: ReadonlySet<string> = new Set(['/change-email']);

const isFactorManagement = (path: string): boolean =>
  path.startsWith('/two-factor/') || path.startsWith('/passkey/');

const SELF_EVENTS: Readonly<Partial<Record<string, AuditAction>>> = {
  '/sign-out': AuditAction.LOGOUT,
  '/change-password': AuditAction.PASSWORD_CHANGED,
  '/change-email': AuditAction.EMAIL_CHANGE_REQUESTED,
  '/two-factor/disable': AuditAction.MFA_DISABLED,
  '/two-factor/generate-backup-codes': AuditAction.MFA_BACKUP_CODES_REGENERATED,
  '/passkey/verify-registration': AuditAction.PASSKEY_ADDED,
  '/passkey/delete-passkey': AuditAction.PASSKEY_REMOVED,
};

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

type Dict = Record<string, unknown>;

const asDict = (value: unknown): Dict =>
  typeof value === 'object' && value !== null ? (value as Dict) : {};

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const badRequest = (message: string): APIError =>
  new APIError('BAD_REQUEST', { code: ErrorCode.VALIDATION_ERROR, message });

/**
 * Applies Vunlera's rules to every Better Auth endpoint, which Nest guards
 * never see.
 *
 * Must be the LAST plugin. After-hooks run in plugin order, and the two-factor
 * plugin withdraws the session of a sign-in that still needs a second factor:
 * running earlier would record that sign-in as successful.
 */
export const securityPlugin = ({
  prisma,
  audit,
  policies,
  lockout,
}: SecurityPluginDeps) => {
  /**
   * A password-only session must not be able to add or remove factors once the
   * account has one: a stolen password would otherwise be enough to enrol the
   * thief's own authenticator.
   */
  const assertMfa = (
    path: string,
    principal: Principal,
    hasSecondFactor: boolean,
  ): void => {
    if (OPEN_PATHS.has(path)) return;
    if (!hasSecondFactor && ENROLMENT_PATHS.has(path)) return;
    const allowed =
      principal.mfaStatus === 'satisfied' &&
      (principal.mfaVerified || !hasSecondFactor || !isFactorManagement(path));
    if (allowed) return;
    throw new APIError('FORBIDDEN', {
      code: hasSecondFactor
        ? ErrorCode.MFA_STEP_UP_REQUIRED
        : ErrorCode.MFA_ENROLLMENT_REQUIRED,
      message: hasSecondFactor
        ? 'Sign in with your second factor to continue.'
        : 'Set up a second factor to continue.',
    });
  };

  const assertFresh = ({ sessionCreatedAt }: Principal): void => {
    const ageMs = Date.now() - sessionCreatedAt.getTime();
    if (ageMs <= FRESH_SESSION_SECONDS * 1000) return;
    throw new APIError('FORBIDDEN', {
      code: ErrorCode.SESSION_NOT_FRESH,
      message: 'Sign in again to confirm this action.',
    });
  };

  const assertNotLocked = async (email: string): Promise<void> => {
    if (!(await lockout.isLocked(email))) return;
    await audit.observe({
      action: AuditAction.LOGIN_FAILED,
      outcome: AuditOutcome.DENIED,
      resourceType: 'auth',
      metadata: { email, reason: ErrorCode.ACCOUNT_TEMPORARILY_LOCKED },
    });
    throw new APIError('TOO_MANY_REQUESTS', {
      code: ErrorCode.ACCOUNT_TEMPORARILY_LOCKED,
      message: 'Too many failed attempts. Try again later.',
    });
  };

  const before = createAuthMiddleware(async (ctx) => {
    const path = ctx.path;
    const body = asDict(ctx.body);
    if (!isOffered(path)) {
      throw new APIError('NOT_FOUND', {
        code: ErrorCode.NOT_FOUND,
        message: 'Route not found.',
      });
    }

    for (const id of [body.userId, body.id, asDict(ctx.query).id]) {
      // The columns are uuid: anything else would surface as a database error.
      if (typeof id === 'string' && !UUID.test(id)) {
        throw badRequest('Malformed identifier.');
      }
    }

    if (path === '/sign-in/email') {
      const email = asString(body.email);
      if (email) await assertNotLocked(email);
      return;
    }

    if (!ctx.headers) return;
    const current = await getSessionFromCtx(ctx);
    if (!current) return;
    const { token, ...session } = current.session as typeof current.session &
      SessionSnapshot;
    // Custom fields come back from Redis as ISO strings.
    const lastActiveAt = new Date(session.lastActiveAt);

    const verdict = await policies.evaluate({ ...session, lastActiveAt });
    if (!verdict.active) {
      await ctx.context.internalAdapter.deleteSession(token);
      ctx.context.session = null;
      await audit.observe({
        action: AuditAction.SESSION_TERMINATED,
        resourceType: 'session',
        resourceId: session.id,
        targetUserId: session.userId,
        metadata: { reason: verdict.reason },
      });
      return;
    }

    const { principal, hasSecondFactor } = verdict;
    const requestContext = getRequestContext();
    if (requestContext) requestContext.principal = principal;

    const now = new Date();
    if (now.getTime() - lastActiveAt.getTime() > ACTIVITY_WRITE_INTERVAL_MS) {
      await ctx.context.internalAdapter.updateSession(token, {
        lastActiveAt: now,
      });
    }

    assertMfa(path, principal, hasSecondFactor);
    if (FRESH_SESSION_PATHS.has(path)) assertFresh(principal);
    if (path === '/change-password') {
      // A changed password always ends the user's other sessions.
      return { context: { body: { ...body, revokeOtherSessions: true } } };
    }
  });

  const onSignInFailed = async (
    path: string,
    email: string | undefined,
    error: APIError,
  ): Promise<void> => {
    await audit.observe({
      action: SECOND_FACTOR_PATHS.has(path)
        ? AuditAction.MFA_FAILED
        : AuditAction.LOGIN_FAILED,
      outcome: AuditOutcome.FAILURE,
      resourceType: 'auth',
      metadata: { email, method: path, reason: error.body?.code },
    });
    // 401 is a wrong password or an unknown address. Other refusals
    // (unverified, suspended) only happen after a correct password.
    if (!email || error.statusCode !== 401) return;
    if (await lockout.recordFailure(email)) {
      await audit.observe({
        action: AuditAction.ACCOUNT_LOCKED,
        outcome: AuditOutcome.DENIED,
        resourceType: 'auth',
        metadata: { email },
      });
    }
  };

  const onSignedIn = async (path: string, userId: string): Promise<void> => {
    // The same endpoint confirms TOTP enrolment and completes a sign-in. Only
    // the former starts with an authenticated caller.
    const enrolment =
      SECOND_FACTOR_PATHS.has(path) &&
      getRequestContext()?.principal !== undefined;
    const user = await prisma.unscoped.user.update({
      where: { id: userId },
      data: enrolment ? {} : { lastLoginAt: new Date() },
      select: { id: true, email: true, role: true },
    });
    if (!enrolment) await lockout.reset(user.email);
    await audit.observe({
      action: enrolment ? AuditAction.MFA_ENABLED : AuditAction.LOGIN_SUCCESS,
      resourceType: enrolment ? 'user' : 'auth',
      resourceId: user.id,
      actor: { userId: user.id, email: user.email, role: user.role },
      metadata: { method: path },
    });
  };

  const after = createAuthMiddleware(async (ctx) => {
    const path = ctx.path;
    const returned: unknown = ctx.context.returned;
    const error = isAPIError(returned) ? returned : null;
    const body = asDict(ctx.body);
    const result = asDict(returned);

    if (SIGN_IN_PATHS.has(path)) {
      if (error) {
        await onSignInFailed(path, asString(body.email), error);
        return;
      }
      // Password accepted, second factor still to come: not a sign-in yet.
      if (result.twoFactorRedirect) return;
      const userId =
        ctx.context.newSession?.user.id ?? asString(asDict(result.user).id);
      if (userId) await onSignedIn(path, userId);
      return;
    }

    if (error) {
      return;
    }

    if (path === '/request-password-reset') {
      // Asked for by an ADMIN through UsersService, which records it.
      if (!ctx.request) return;
      await audit.observe({
        action: AuditAction.PASSWORD_RESET_REQUESTED,
        resourceType: 'auth',
        metadata: { email: asString(body.email) },
      });
      return;
    }

    const selfAction = SELF_EVENTS[path];
    const principal = getRequestContext()?.principal;
    if (!selfAction || !principal) return;
    if (path === '/passkey/verify-registration' && !principal.mfaVerified) {
      // Registration has just verified the user through the authenticator.
      const current = await getSessionFromCtx(ctx);
      if (current) {
        await ctx.context.internalAdapter.updateSession(current.session.token, {
          mfaVerified: true,
        });
      }
    }
    await audit.observe({
      action: selfAction,
      resourceType: 'user',
      resourceId: principal.userId,
    });
  });

  return {
    id: 'vunlera-security',
    hooks: {
      before: [{ matcher: () => true, handler: before }],
      after: [{ matcher: () => true, handler: after }],
    },
  } satisfies BetterAuthPlugin;
};
