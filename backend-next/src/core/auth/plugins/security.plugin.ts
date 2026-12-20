import type { BetterAuthPlugin } from 'better-auth';
import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
  isAPIError,
} from 'better-auth/api';
import type { Redis } from 'ioredis';
import {
  getRequestContext,
  type Principal,
} from '../../../common/context/request-context';
import { ErrorCode } from '../../../common/errors/error-codes';
import { AuditOutcome } from '../../../generated/prisma/enums';
import { AuditAction } from '../../../modules/audit/audit.constants';
import type { AuditService } from '../../../modules/audit/audit.service';
import {
  type SecurityAlert,
  securityAlerts,
  type SecurityAlertsService,
} from '../../../modules/notifications/security-alerts.service';
import type {
  SessionPolicyService,
  SessionSnapshot,
  SessionVerdict,
} from '../../../modules/security-policies/session-policy.service';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  ACTIVITY_WRITE_INTERVAL_MS,
  LAST_FACTOR_REFUSAL,
} from '../auth.constants';
import {
  type BreachedPasswordService,
  PASSWORD_COMPROMISED_MESSAGE,
} from '../breached-password.service';
import { isFresh } from '../freshness';
import type {
  LoginLockoutService,
  PasswordAttempt,
} from '../login-lockout.service';
import { revokeVerifications } from '../trusted-devices';

export interface SecurityPluginDeps {
  prisma: PrismaService;
  redis: Redis;
  audit: AuditService;
  policies: SessionPolicyService;
  lockout: LoginLockoutService;
  breached: BreachedPasswordService;
  alerts: SecurityAlertsService;
}

type ActiveSession = Extract<SessionVerdict, { active: true }>;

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
export const isOffered = (path: string): boolean =>
  OPEN_PATHS.has(path) ||
  ENROLMENT_PATHS.has(path) ||
  SIGNED_IN_PATHS.has(path);

export const needsSession = (path: string): boolean => !OPEN_PATHS.has(path);

/** Critical: identity must have been proven recently. */
const FRESH_SESSION_PATHS: ReadonlySet<string> = new Set([
  '/change-email',
  '/two-factor/enable',
  '/two-factor/disable',
  '/two-factor/get-totp-uri',
  '/two-factor/generate-backup-codes',
  '/passkey/generate-register-options',
  '/passkey/verify-registration',
  '/passkey/delete-passkey',
]);

const FACTOR_REMOVAL_PATHS: ReadonlySet<string> = new Set([
  '/two-factor/disable',
  '/passkey/delete-passkey',
]);

/** Check the password of the signed-in user, so they could serve to guess it. */
const PASSWORD_CHECK_PATHS: ReadonlySet<string> = new Set([
  '/change-password',
  '/two-factor/enable',
  '/two-factor/disable',
  '/two-factor/get-totp-uri',
  '/two-factor/generate-backup-codes',
]);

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

const SELF_ALERTS: Readonly<Partial<Record<string, SecurityAlert>>> = {
  '/change-password': securityAlerts.passwordChanged,
  '/two-factor/disable': securityAlerts.mfaDisabled,
  '/two-factor/generate-backup-codes': securityAlerts.backupCodesRegenerated,
  '/passkey/verify-registration': securityAlerts.passkeyAdded,
  '/passkey/delete-passkey': securityAlerts.passkeyRemoved,
};

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

type Dict = Record<string, unknown>;

const asDict = (value: unknown): Dict =>
  typeof value === 'object' && value !== null ? (value as Dict) : {};

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

type Status = ConstructorParameters<typeof APIError>[0];

const refusal = (status: Status, code: ErrorCode, message: string): APIError =>
  new APIError(status, { code, message });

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
  redis,
  audit,
  policies,
  lockout,
  breached,
  alerts,
}: SecurityPluginDeps) => {
  /**
   * A password-only session must not be able to add or remove factors once the
   * account has one: a stolen password would otherwise be enough to enrol the
   * thief's own authenticator.
   */
  const assertMfa = (
    path: string,
    { principal, factors }: ActiveSession,
  ): void => {
    if (OPEN_PATHS.has(path)) return;
    const hasFactor = factors.totp || factors.passkeys > 0;
    if (!hasFactor && ENROLMENT_PATHS.has(path)) return;
    const allowed =
      principal.mfaStatus === 'satisfied' &&
      (principal.mfaVerified || !hasFactor || !isFactorManagement(path));
    if (allowed) return;
    throw hasFactor
      ? refusal(
          'FORBIDDEN',
          ErrorCode.MFA_STEP_UP_REQUIRED,
          'Sign in with your second factor to continue.',
        )
      : refusal(
          'FORBIDDEN',
          ErrorCode.MFA_ENROLLMENT_REQUIRED,
          'Set up a second factor to continue.',
        );
  };

  const assertFresh = (principal: Principal): void => {
    if (isFresh(principal)) return;
    throw refusal(
      'FORBIDDEN',
      ErrorCode.SESSION_NOT_FRESH,
      'Confirm your identity to do this.',
    );
  };

  /**
   * Otherwise the account would be left with its password alone. Spares the
   * usual case a failed query; the database has the last word.
   */
  const assertNotLastFactor = ({
    mfaRequired,
    factors,
  }: ActiveSession): void => {
    const count = factors.passkeys + (factors.totp ? 1 : 0);
    if (!mfaRequired || count > 1) return;
    throw new APIError('CONFLICT', { ...LAST_FACTOR_REFUSAL });
  };

  /**
   * With a session, these endpoints confirm an enrolment. Better Auth would also
   * check codes of an enrolled factor there, without counting the failures.
   */
  const assertEnrolling = (path: string, { factors }: ActiveSession): void => {
    if (path === '/two-factor/verify-totp' && !factors.totp) return;
    throw refusal(
      'CONFLICT',
      ErrorCode.MFA_ALREADY_VERIFIED,
      'You are already signed in with this factor.',
    );
  };

  const assertNotBreached = async (password: string): Promise<void> => {
    if (!(await breached.isBreached(password))) return;
    throw refusal(
      'BAD_REQUEST',
      ErrorCode.PASSWORD_COMPROMISED,
      PASSWORD_COMPROMISED_MESSAGE,
    );
  };

  /** From `before` to `after`, for requests that check a password. */
  const attempts = new WeakMap<Request, PasswordAttempt>();

  const beginAttempt = async (
    request: Request | undefined,
    email: string,
  ): Promise<void> => {
    if (!request) return;
    const attempt = await lockout.begin(email);
    if (attempt) {
      attempts.set(request, attempt);
      return;
    }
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
    // `request` is absent when Nest code calls an endpoint itself.
    if (ctx.request && !isOffered(path)) {
      throw refusal('NOT_FOUND', ErrorCode.NOT_FOUND, 'Route not found.');
    }

    for (const id of [body.userId, body.id, asDict(ctx.query).id]) {
      // The columns are uuid: anything else would surface as a database error.
      if (typeof id === 'string' && !UUID.test(id)) {
        throw refusal(
          'BAD_REQUEST',
          ErrorCode.VALIDATION_ERROR,
          'Malformed identifier.',
        );
      }
    }

    if (path === '/sign-in/email') {
      const email = asString(body.email);
      if (email) await beginAttempt(ctx.request, email);
      return;
    }

    const newPassword = asString(body.newPassword);
    if (path === '/reset-password' && newPassword) {
      await assertNotBreached(newPassword);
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

    const { principal } = verdict;
    const requestContext = getRequestContext();
    if (requestContext) requestContext.principal = principal;

    const now = new Date();
    if (now.getTime() - lastActiveAt.getTime() > ACTIVITY_WRITE_INTERVAL_MS) {
      await ctx.context.internalAdapter.updateSession(token, {
        lastActiveAt: now,
      });
    }

    if (ctx.request && SECOND_FACTOR_PATHS.has(path)) {
      assertEnrolling(path, verdict);
    }
    assertMfa(path, verdict);
    if (FRESH_SESSION_PATHS.has(path)) assertFresh(principal);
    if (FACTOR_REMOVAL_PATHS.has(path)) assertNotLastFactor(verdict);
    if (path === '/change-password' && newPassword) {
      await assertNotBreached(newPassword);
    }
    // Last: `after` does not run when a check above refuses the request.
    if (PASSWORD_CHECK_PATHS.has(path)) {
      await beginAttempt(ctx.request, principal.email);
    }
    if (path === '/change-password') {
      // A changed password always ends the user's other sessions.
      return { context: { body: { ...body, revokeOtherSessions: true } } };
    }
  });

  const onWrongPassword = async ({
    email,
    last,
  }: PasswordAttempt): Promise<void> => {
    if (!last) return;
    await audit.observe({
      action: AuditAction.ACCOUNT_LOCKED,
      outcome: AuditOutcome.DENIED,
      resourceType: 'auth',
      metadata: { email },
    });
    // Not awaited: response time must not reveal whether the account exists.
    void alerts.raise({ email }, securityAlerts.accountLocked);
  };

  const onSignInFailed = async (
    path: string,
    email: string | undefined,
    error: APIError,
    attempt: PasswordAttempt | undefined,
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
    if (!attempt) return;
    if (error.statusCode === 401) await onWrongPassword(attempt);
    else await lockout.cancel(attempt);
  };

  /** The same for a password asked during a session. */
  const onPasswordChecked = async (
    path: string,
    error: APIError | null,
    attempt: PasswordAttempt,
  ): Promise<void> => {
    if (!error) {
      await lockout.reset(attempt.email);
      return;
    }
    if (error.body?.code !== 'INVALID_PASSWORD') {
      await lockout.cancel(attempt);
      return;
    }
    const sessionId = getRequestContext()?.principal?.sessionId;
    await audit.observe({
      action: AuditAction.REAUTHENTICATION_FAILED,
      outcome: AuditOutcome.FAILURE,
      resourceType: 'session',
      resourceId: sessionId,
      metadata: { method: path },
    });
    await onWrongPassword(attempt);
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
    if (enrolment) {
      await alerts.raise({ id: user.id }, securityAlerts.mfaEnabled);
    }
  };

  const after = createAuthMiddleware(async (ctx) => {
    const path = ctx.path;
    const returned: unknown = ctx.context.returned;
    const error = isAPIError(returned) ? returned : null;
    const body = asDict(ctx.body);
    const result = asDict(returned);
    const attempt = ctx.request && attempts.get(ctx.request);

    if (SIGN_IN_PATHS.has(path)) {
      // A reauthentication: AccountSecurityService counts and records it.
      if (!ctx.request) return;
      if (error) {
        await onSignInFailed(path, asString(body.email), error, attempt);
        return;
      }
      // Password accepted, second factor still to come: not a sign-in yet.
      if (result.twoFactorRedirect) {
        if (attempt) await lockout.cancel(attempt);
        return;
      }
      const userId =
        ctx.context.newSession?.user.id ?? asString(asDict(result.user).id);
      if (userId) await onSignedIn(path, userId);
      return;
    }

    if (attempt) await onPasswordChecked(path, error, attempt);
    if (error) return;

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
    if (path === '/two-factor/disable' || path === '/change-password') {
      await revokeVerifications({ prisma, redis }, principal.userId);
    }
    await audit.observe({
      action: selfAction,
      resourceType: 'user',
      resourceId: principal.userId,
    });
    const alert = SELF_ALERTS[path];
    if (alert) await alerts.raise({ id: principal.userId }, alert);
  });

  return {
    id: 'vunlera-security',
    hooks: {
      before: [{ matcher: () => true, handler: before }],
      after: [{ matcher: () => true, handler: after }],
    },
  } satisfies BetterAuthPlugin;
};
