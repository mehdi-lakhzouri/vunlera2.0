import { passkey } from '@better-auth/passkey';
import { redisStorage } from '@better-auth/redis-storage';
import { Logger } from '@nestjs/common';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError } from 'better-auth/api';
import {
  admin,
  captcha,
  lastLoginMethod,
  twoFactor,
} from 'better-auth/plugins';
import {
  CLIENT_IP_HEADER,
  getRequestContext,
} from '../../common/context/request-context';
import { ErrorCode } from '../../common/errors/error-codes';
import type { AppConfig } from '../../config/app-config';
import type { User } from '../../generated/prisma/client';
import { GlobalRole } from '../../generated/prisma/enums';
import { AuditAction } from '../../modules/audit/audit.constants';
import { securityAlerts } from '../../modules/notifications/security-alerts.service';
import { describeDevice, formatMailDate } from '../mail/mail-templates';
import type { MailService } from '../mail/mail.service';
import { accessControl, roles } from './access-control';
import {
  AUTH_BASE_PATH,
  AUTH_REDIS_PREFIX,
  EMAIL_VERIFICATION_SECONDS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_RESET_SECONDS,
  SESSION_ABSOLUTE_MAX_SECONDS,
  TRUSTED_DEVICE_SECONDS,
} from './auth.constants';
import { hashPassword, verifyPassword } from './password-hasher';
import {
  securityPlugin,
  type SecurityPluginDeps,
} from './plugins/security.plugin';
import { claimTotpCode } from './totp-replay';
import { revokeVerifications } from './trusted-devices';

export interface AuthDeps extends SecurityPluginDeps {
  config: AppConfig;
  mail: MailService;
}

const APP_NAME = 'Vunlera';

/** Sign-ins that prove a second factor by themselves. */
const MFA_SIGN_IN_PATHS: ReadonlySet<string> = new Set([
  '/passkey/verify-authentication', // user verification is mandatory
  '/two-factor/verify-totp',
  '/two-factor/verify-backup-code',
]);

/** Whether the session being created counts as multi-factor. */
function provesSecondFactor(path: string, twoFactorEnabled: boolean): boolean {
  if (MFA_SIGN_IN_PATHS.has(path)) return true;
  // With TOTP enabled, a password sign-in only keeps its session on a trusted
  // device. Otherwise the two-factor plugin discards it and asks for the code.
  if (path === '/sign-in/email') return twoFactorEnabled;
  if (path === '/two-factor/disable') return false;
  // Session replaced in place, e.g. by a password change.
  return getRequestContext()?.principal?.mfaVerified === true;
}

/**
 * The address that a /verify-email link has just replaced, or null when the link
 * only confirmed an address. Better Auth has already verified the token.
 */
function replacedEmail(token: unknown): string | null {
  if (typeof token !== 'string') return null;
  const payload = JSON.parse(
    Buffer.from(token.split('.')[1], 'base64url').toString(),
  ) as { email?: string; updateTo?: string };
  return payload.updateTo && payload.email ? payload.email : null;
}

export function createAuth(deps: AuthDeps) {
  const { config, prisma, redis, mail, audit, policies, lockout, alerts } =
    deps;
  const logger = new Logger('BetterAuth');
  const baseURL = config.get('BETTER_AUTH_URL', { infer: true });
  const trustedOrigins = config.get('TRUSTED_ORIGINS', { infer: true });
  const cookieDomain = config.get('COOKIE_DOMAIN', { infer: true });
  const turnstileSecret = config.get('TURNSTILE_SECRET_KEY', { infer: true });
  const secure = baseURL.startsWith('https://');

  return betterAuth({
    appName: APP_NAME,
    baseURL,
    basePath: AUTH_BASE_PATH,
    secret: config.get('BETTER_AUTH_SECRET', { infer: true }),
    trustedOrigins,
    telemetry: { enabled: false },

    database: prismaAdapter(prisma.unscoped, {
      provider: 'postgresql',
      transaction: true,
    }),
    secondaryStorage: redisStorage({
      client: redis,
      keyPrefix: AUTH_REDIS_PREFIX,
    }),

    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      password: { hash: hashPassword, verify: verifyPassword },
      resetPasswordTokenExpiresIn: PASSWORD_RESET_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        const active = await prisma.db.user.findUnique({
          where: { id: user.id },
          select: { id: true },
        });
        if (!active) return;
        const request = getRequestContext();
        const expiresInMinutes = PASSWORD_RESET_SECONDS / 60;
        mail.sendInBackground({
          kind: 'password-reset',
          to: user.email,
          subject: `${APP_NAME}: reset your password`,
          context: {
            preheader: `Choose a new password for your ${APP_NAME} account.`,
            resetUrl: url,
            expiresInMinutes,
            requestedAtLabel: formatMailDate(new Date()),
            ipAddressLabel: request?.ipAddress ?? 'Unknown',
            deviceLabel: describeDevice(request?.userAgent),
            eventRef: 'evt_password_reset_req',
          },
          text: [
            `Hello ${user.name},`,
            `Reset your password with this link. It works once and expires in ${expiresInMinutes} minutes:`,
            url,
            'If you did not ask for this, ignore this e-mail: your password is unchanged.',
          ].join('\n\n'),
        });
      },
      onPasswordReset: async ({ user }) => {
        await revokeVerifications(deps, user.id);
        await audit.observe({
          action: AuditAction.PASSWORD_RESET,
          resourceType: 'user',
          resourceId: user.id,
          targetUserId: user.id,
        });
        await alerts.raise({ id: user.id }, securityAlerts.passwordReset);
        // Lets the owner back in while someone else keeps guessing.
        await lockout.reset(user.email);
      },
    },

    emailVerification: {
      sendOnSignIn: true,
      // Would open a session without asking for the second factor.
      autoSignInAfterVerification: false,
      expiresIn: EMAIL_VERIFICATION_SECONDS,
      sendVerificationEmail: ({ user, url, token }) => {
        const expiresInHours = EMAIL_VERIFICATION_SECONDS / 3_600;
        // Second link of an address change: `user.email` is the new address.
        const previousEmail = replacedEmail(token);
        mail.sendInBackground({
          kind: previousEmail ? 'email-change-verify' : 'email-verification',
          to: user.email,
          subject: `${APP_NAME}: verify your e-mail address`,
          context: {
            preheader: `Confirm your email address on ${APP_NAME}.`,
            confirmUrl: url,
            expiresInHours,
            oldEmail: previousEmail,
            newEmail: user.email,
            eventRef: 'evt_email_verification',
          },
          text: [
            `Hello ${user.name},`,
            `Confirm your e-mail address with this link, valid for ${expiresInHours} hours:`,
            url,
          ].join('\n\n'),
        });
        return Promise.resolve();
      },
      afterEmailVerification: (user) =>
        audit.observe({
          action: AuditAction.EMAIL_VERIFIED,
          resourceType: 'user',
          resourceId: user.id,
          targetUserId: user.id,
        }),
    },

    user: {
      // Two links: the current address approves, then the new one proves that it
      // exists. A taken address gets the same answer and no e-mail.
      changeEmail: {
        enabled: true,
        sendChangeEmailConfirmation: ({ user, newEmail, url }) => {
          mail.sendInBackground({
            kind: 'email-change-notice',
            to: user.email,
            subject: `${APP_NAME}: approve the change of your e-mail address`,
            context: {
              preheader: `Approve the new e-mail address of your ${APP_NAME} account.`,
              requestedAtLabel: formatMailDate(new Date()),
              oldEmail: user.email,
              newEmail,
              confirmUrl: url,
              expiresInHours: EMAIL_VERIFICATION_SECONDS / 3_600,
              forgotPasswordUrl: `${config.get('FRONTEND_URL', { infer: true })}/forgot-password`,
              eventRef: 'evt_email_change_request',
            },
            text: [
              `Hello ${user.name},`,
              `You asked to replace this address with ${newEmail}. Confirm with this link:`,
              url,
              'We will then write to the new address to verify it. If this was not you, do not use the link and change your password.',
            ].join('\n\n'),
          });
          return Promise.resolve();
        },
      },
      additionalFields: {
        firstName: { type: 'string', required: false },
        lastName: { type: 'string', required: false },
        phone: { type: 'string', required: false },
        suspendedAt: { type: 'date', required: false, input: false },
        suspendedById: {
          type: 'string',
          required: false,
          input: false,
          returned: false,
        },
      },
    },

    session: {
      // Sessions are opaque and checked on the server for every request: no
      // cookie cache. Redis serves reads, PostgreSQL keeps the durable copy.
      storeSessionInDatabase: true,
      cookieCache: { enabled: false },
      // expires_at is an absolute limit, set per role in the hook below. The
      // idle timeout is applied by the security plugin from last_active_at.
      expiresIn: SESSION_ABSOLUTE_MAX_SECONDS,
      disableSessionRefresh: true,
      // Off: Better Auth only looks at the creation date. The security plugin
      // also accepts a reauthentication.
      freshAge: 0,
      additionalFields: {
        lastActiveAt: { type: 'date', required: false, input: false },
        mfaVerified: {
          type: 'boolean',
          required: false,
          input: false,
          defaultValue: false,
        },
      },
    },

    verification: { storeIdentifier: 'hashed', storeInDatabase: true },

    rateLimit: {
      enabled: config.get('RATE_LIMIT_ENABLED', { infer: true }),
      storage: 'secondary-storage',
    },

    advanced: {
      // Explicit: Better Auth turns both checks off when it finds NODE_ENV=test
      // or a TEST variable.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      cookiePrefix: 'vunlera',
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax', secure },
      crossSubDomainCookies: cookieDomain
        ? { enabled: true, domain: cookieDomain }
        : undefined,
      database: { generateId: 'uuid' },
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    },

    databaseHooks: {
      session: {
        create: {
          before: async (session, ctx) => {
            const user = await prisma.db.user.findUnique({
              where: { id: session.userId },
              select: { role: true, twoFactorEnabled: true },
            });
            if (!user) {
              // Deleted account. Same answer as a wrong password.
              throw new APIError('UNAUTHORIZED', {
                code: 'INVALID_EMAIL_OR_PASSWORD',
                message: 'Invalid email or password',
              });
            }
            // Better Auth has just validated the code, at sign-in or enrolment.
            if (ctx?.path === '/two-factor/verify-totp') {
              const { code } = ctx.body as { code: string };
              if (!(await claimTotpCode(redis, session.userId, code))) {
                throw new APIError('UNAUTHORIZED', {
                  code: ErrorCode.TOTP_CODE_ALREADY_USED,
                  message: 'This code was already used. Wait for the next one.',
                });
              }
            }
            const { sessionMaxMinutes } = await policies.forRole(user.role);
            const now = Date.now();
            return {
              data: {
                ...session,
                expiresAt: new Date(now + sessionMaxMinutes * 60_000),
                lastActiveAt: new Date(now),
                mfaVerified: provesSecondFactor(
                  ctx?.path ?? '',
                  user.twoFactorEnabled,
                ),
              },
            };
          },
        },
      },
      user: {
        update: {
          // Keeps the suspension details in step with the Admin plugin.
          before: (data) => {
            if (typeof data.banned !== 'boolean') return Promise.resolve();
            const actorId = getRequestContext()?.principal?.userId ?? null;
            return Promise.resolve({
              data: {
                ...data,
                suspendedAt: data.banned ? new Date() : null,
                suspendedById: data.banned ? actorId : null,
              },
            });
          },
          after: async (user, ctx) => {
            if (ctx?.path !== '/verify-email') return;
            const previousEmail = replacedEmail(
              (ctx.query as { token?: unknown } | undefined)?.token,
            );
            if (!previousEmail) return;
            await ctx.context.internalAdapter.deleteUserSessions(user.id);
            await audit.observe({
              action: AuditAction.EMAIL_CHANGED,
              resourceType: 'user',
              resourceId: user.id,
              targetUserId: user.id,
              actor: {
                userId: user.id,
                email: previousEmail,
                role: (user as unknown as User).role,
              },
              metadata: {
                changes: { email: { from: previousEmail, to: user.email } },
              },
            });
            await alerts.raise({ id: user.id }, securityAlerts.emailChanged, {
              sendTo: previousEmail,
            });
          },
        },
      },
    },

    plugins: [
      // For its user and session columns, and to refuse suspended users. None of
      // its routes is offered, see securityPlugin.
      admin({
        ac: accessControl,
        roles,
        defaultRole: GlobalRole.VIEWER,
        adminRoles: [GlobalRole.ADMIN],
        bannedUserMessage: 'This account is suspended.',
      }),
      twoFactor({
        issuer: APP_NAME,
        trustDeviceMaxAge: TRUSTED_DEVICE_SECONDS,
      }),
      passkey({
        rpID: config.get('PASSKEY_RP_ID', { infer: true }),
        rpName: APP_NAME,
        origin: trustedOrigins,
        // Makes a passkey two factors: the device, plus a PIN or biometrics.
        authenticatorSelection: {
          residentKey: 'preferred',
          userVerification: 'required',
        },
      }),
      lastLoginMethod({ storeInDatabase: true }),
      ...(turnstileSecret
        ? [
            captcha({
              provider: 'cloudflare-turnstile',
              secretKey: turnstileSecret,
              endpoints: ['/sign-in/email', '/request-password-reset'],
            }),
          ]
        : []),
      securityPlugin(deps), // must stay last
    ],

    // Better Auth's refusals still become its own responses. Anything else
    // reaches AuthController instead of an empty 500.
    onAPIError: { throw: true },

    logger: {
      level: 'warn',
      log: (level, message, ...args) => {
        const err = args.find((arg) => arg instanceof Error);
        const method = level === 'error' || level === 'warn' ? level : 'debug';
        logger[method]({ err, eventType: 'auth.library_log' }, message);
      },
    },
  } satisfies BetterAuthOptions);
}

export type Auth = ReturnType<typeof createAuth>;
