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
import { AuditOutcome, GlobalRole } from '../../../generated/prisma/enums';
import { AuditAction } from '../../../modules/audit/audit.constants';
import type { AuditService } from '../../../modules/audit/audit.service';
import type {
  SessionPolicyService,
  SessionSnapshot,
} from '../../../modules/security-policies/session-policy.service';
import type { PrismaService } from '../../prisma/prisma.service';
import { ACTIVITY_WRITE_INTERVAL_MS } from '../auth.constants';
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

const isFactorManagement = (path: string): boolean =>
  path.startsWith('/two-factor/') || path.startsWith('/passkey/');

/** /admin/update-user may only touch fields without a dedicated endpoint. */
const ADMIN_EDITABLE_FIELDS: ReadonlySet<string> = new Set([
  'name',
  'firstName',
  'lastName',
  'phone',
  'image',
]);

const ADMIN_EVENTS: Readonly<Partial<Record<string, AuditAction>>> = {
  '/admin/create-user': AuditAction.ACCOUNT_CREATED,
  '/admin/update-user': AuditAction.ACCOUNT_UPDATED,
  '/admin/set-role': AuditAction.ROLE_CHANGED,
  '/admin/ban-user': AuditAction.ACCOUNT_SUSPENDED,
  '/admin/unban-user': AuditAction.ACCOUNT_REACTIVATED,
  '/admin/set-user-password': AuditAction.PASSWORD_SET_BY_ADMIN,
  '/admin/revoke-user-session': AuditAction.SESSION_REVOKED,
  '/admin/revoke-user-sessions': AuditAction.SESSION_REVOKED,
};

const SELF_EVENTS: Readonly<Partial<Record<string, AuditAction>>> = {
  '/sign-out': AuditAction.LOGOUT,
  '/revoke-session': AuditAction.SESSION_REVOKED,
  '/revoke-sessions': AuditAction.SESSION_REVOKED,
  '/revoke-other-sessions': AuditAction.SESSION_REVOKED,
  '/change-password': AuditAction.PASSWORD_CHANGED,
  '/two-factor/disable': AuditAction.MFA_DISABLED,
  '/two-factor/generate-backup-codes': AuditAction.MFA_BACKUP_CODES_REGENERATED,
  '/passkey/verify-registration': AuditAction.PASSKEY_ADDED,
  '/passkey/delete-passkey': AuditAction.PASSKEY_REMOVED,
};

/** Better Auth keeps the target's sessions alive on these. Vunlera does not. */
const REVOKES_TARGET_SESSIONS: ReadonlySet<string> = new Set([
  '/admin/set-role',
  '/admin/set-user-password',
]);

const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;

type Dict = Record<string, unknown>;

const asDict = (value: unknown): Dict =>
  typeof value === 'object' && value !== null ? (value as Dict) : {};

const asString = (value: unknown): string | undefined =>
  typeof value === 'string' ? value : undefined;

const badRequest = (message: string): APIError =>
  new APIError('BAD_REQUEST', { code: ErrorCode.VALIDATION_ERROR, message });

/**
 * Applies Vunlera's rules to every Better Auth endpoint, including the Admin
 * plugin, which Nest guards never see.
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
   * Clear answer for the common case. What makes the rule hold under
   * concurrency is the database trigger users_last_admin_guard.
   */
  const assertNotLastAdmin = async (userId: string): Promise<void> => {
    const admins = await prisma.db.user.findMany({
      where: { role: GlobalRole.ADMIN, banned: false },
      select: { id: true },
      take: 2,
    });
    if (admins.length === 1 && admins[0].id === userId) {
      throw new APIError('CONFLICT', {
        code: ErrorCode.LAST_ADMIN_PROTECTED,
        message: 'At least one active administrator is required.',
      });
    }
  };

  const checkAdminRequest = async (path: string, body: Dict): Promise<void> => {
    // Better Auth accepts several roles per user; Vunlera has exactly one.
    if ('role' in body && typeof body.role !== 'string') {
      throw badRequest('Exactly one role is expected.');
    }
    if (path === '/admin/update-user') {
      const refused = Object.keys(asDict(body.data)).filter(
        (field) => !ADMIN_EDITABLE_FIELDS.has(field),
      );
      if (refused.length > 0) {
        throw badRequest(`Not editable here: ${refused.join(', ')}.`);
      }
    }
    const userId = asString(body.userId);
    const removesAdmin =
      path === '/admin/ban-user' ||
      (path === '/admin/set-role' && body.role !== GlobalRole.ADMIN);
    if (userId && removesAdmin) await assertNotLastAdmin(userId);
  };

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
    if (path.startsWith('/admin/')) await checkAdminRequest(path, body);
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
      if (path.startsWith('/admin/') && error.statusCode === 403) {
        await audit.observe({
          action: AuditAction.ACCESS_DENIED,
          outcome: AuditOutcome.DENIED,
          resourceType: 'route',
          resourceId: path,
          targetUserId: asString(body.userId),
        });
      }
      return;
    }

    if (path === '/request-password-reset') {
      await audit.observe({
        action: AuditAction.PASSWORD_RESET_REQUESTED,
        resourceType: 'auth',
        metadata: { email: asString(body.email) },
      });
      return;
    }

    const adminAction = ADMIN_EVENTS[path];
    if (adminAction) {
      const target = asString(body.userId) ?? asString(asDict(result.user).id);
      if (target && REVOKES_TARGET_SESSIONS.has(path)) {
        await ctx.context.internalAdapter.deleteUserSessions(target);
      }
      await audit.observe({
        action: adminAction,
        resourceType: 'user',
        resourceId: target,
        targetUserId: target,
        metadata: {
          role: body.role,
          reason: body.banReason,
          expiresInSeconds: body.banExpiresIn,
          fields: body.data && Object.keys(asDict(body.data)),
        },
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
