import { ErrorCode } from '../../common/errors/error-codes';

export const AUTH_BASE_PATH = '/api/v1/auth';

export const AUTH_REDIS_PREFIX = 'vunlera:auth:';

/**
 * Ceiling for any session. authentication_policies.session_max_minutes can only
 * shorten it (CHECK authentication_policies_durations_check).
 */
export const SESSION_ABSOLUTE_MAX_SECONDS = 24 * 60 * 60;

/** How recent a sign-in or reauthentication must be for critical actions. */
export const FRESH_SESSION_SECONDS = 15 * 60;

/** last_active_at is written at most this often. */
export const ACTIVITY_WRITE_INTERVAL_MS = 60 * 1000;

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

/** Same thresholds as the legacy backend. */
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_SECONDS = 15 * 60;

export const EMAIL_VERIFICATION_SECONDS = 24 * 60 * 60;
export const PASSWORD_RESET_SECONDS = 30 * 60;
export const TRUSTED_DEVICE_SECONDS = 7 * 24 * 60 * 60;

export const LAST_FACTOR_REFUSAL = {
  code: ErrorCode.MFA_REQUIRED_BY_POLICY,
  message: 'Your role requires a second factor. Add another one first.',
} as const;

/** Frontend page that receives the token of a password reset link. */
export const RESET_PASSWORD_PATH = '/reset-password';
