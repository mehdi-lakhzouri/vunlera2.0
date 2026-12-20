export interface FieldIssue {
  field: string;
  messages: string[];
}

/** Every failure of the API, whether it came from Nest or from Better Auth. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
    readonly extra: {
      details?: unknown;
      requestId?: string;
      /** Seconds. */
      retryAfter?: number;
    } = {},
  ) {
    super(message);
    this.name = "ApiError";
  }

  /** What VALIDATION_ERROR says about each field. */
  get issues(): FieldIssue[] {
    return Array.isArray(this.extra.details)
      ? (this.extra.details as FieldIssue[])
      : [];
  }
}

export const isApiError = (error: unknown, code?: string): error is ApiError =>
  error instanceof ApiError && (code === undefined || error.code === code);

/** Only where the API's own message does not tell the user what to do next. */
const MESSAGES: Record<string, string> = {
  NETWORK_ERROR: "The API cannot be reached. Check your connection and retry.",
  INTERNAL_SERVER_ERROR: "Something went wrong on our side. Try again later.",
  UNAUTHORIZED: "Your session has ended. Sign in again.",

  INVALID_EMAIL_OR_PASSWORD: "Invalid email or password.",
  INVALID_PASSWORD: "The current password is incorrect.",
  EMAIL_NOT_VERIFIED:
    "Your email address is not verified yet. We have just sent you a new link.",
  BANNED_USER: "This account is suspended. Contact an administrator.",
  ACCOUNT_TEMPORARILY_LOCKED:
    "Too many failed attempts. Wait 15 minutes, or reset your password.",
  INVALID_CODE: "This code is not valid. Try the next one.",
  INVALID_BACKUP_CODE: "This recovery code is not valid or was already used.",
  TOTP_CODE_ALREADY_USED:
    "This code was already used. Sign in again with the next one.",
  INVALID_TWO_FACTOR_COOKIE: "This step has expired. Enter your password again.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE:
    "Too many wrong codes. Enter your password again.",
  REAUTHENTICATION_FAILED:
    "Wrong password or code. A code works only once: wait for the next one.",
  MFA_CODE_REQUIRED: "Enter the code of your authenticator app.",
  MFA_REQUIRED_BY_POLICY:
    "Your role needs a second factor. Add another one before removing this one.",
  PASSWORD_COMPROMISED:
    "This password appears in a known data breach. Choose another one.",

  MISSING_RESPONSE: "Complete the CAPTCHA and retry.",
  VERIFICATION_FAILED: "The CAPTCHA has expired. Try again.",
  UNKNOWN_ERROR: "The CAPTCHA service did not answer. Try again later.",

  AUTH_CANCELLED: "The passkey request was cancelled or not recognised.",
  ERROR_CEREMONY_ABORTED: "The passkey request was cancelled.",
  ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED:
    "This device already has a passkey for your account.",
};

export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) {
    return "Something went wrong. Please try again.";
  }
  if (error.code === "RATE_LIMIT_EXCEEDED" || error.status === 429) {
    const { retryAfter } = error.extra;
    if (retryAfter) return `Too many requests. Retry in ${retryAfter} seconds.`;
  }
  return MESSAGES[error.code] ?? error.message;
}
