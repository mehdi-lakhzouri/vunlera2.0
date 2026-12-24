export const AuthMethod = {
  BROWSER: 'BROWSER',
  HTTP: 'HTTP',
  FORM: 'FORM',
  JSON: 'JSON',
  MANUAL: 'MANUAL',
  AI_ASSISTED: 'AI_ASSISTED',
} as const;
export type AuthMethod = keyof typeof AuthMethod;

export const AuthProfileStatus = {
  NOT_TESTED: 'NOT_TESTED',
  TESTING: 'TESTING',
  VERIFIED: 'VERIFIED',
  FAILED: 'FAILED',
  INCONCLUSIVE: 'INCONCLUSIVE',
  STALE: 'STALE',
  DISABLED: 'DISABLED',
} as const;
export type AuthProfileStatus = keyof typeof AuthProfileStatus;

export const AuthProfileState = {
  ACTIVE: 'ACTIVE',
  ARCHIVED: 'ARCHIVED',
  DELETED: 'DELETED',
} as const;
export type AuthProfileState = keyof typeof AuthProfileState;

export const AuthTestStatus = {
  QUEUED: 'QUEUED',
  RUNNING: 'RUNNING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  TIMED_OUT: 'TIMED_OUT',
} as const;
export type AuthTestStatus = keyof typeof AuthTestStatus;

export const AuthTestVerdict = {
  VERIFIED: 'VERIFIED',
  FAILED: 'FAILED',
  INCONCLUSIVE: 'INCONCLUSIVE',
} as const;
export type AuthTestVerdict = keyof typeof AuthTestVerdict;

export const AuthTestStep = {
  PREPARING: 'PREPARING',
  CHECKING_ANONYMOUS: 'CHECKING_ANONYMOUS',
  SIGNING_IN: 'SIGNING_IN',
  VERIFYING: 'VERIFYING',
} as const;
export type AuthTestStep = keyof typeof AuthTestStep;

export const AuthTestReason = {
  LOGIN_FAILED: 'LOGIN_FAILED',
  IDENTITY_MISMATCH: 'IDENTITY_MISMATCH',
  CHALLENGE: 'CHALLENGE',
  OUT_OF_SCOPE: 'OUT_OF_SCOPE',
  PROOF_IS_PUBLIC: 'PROOF_IS_PUBLIC',
  PREVIOUS_SESSION_ACTIVE: 'PREVIOUS_SESSION_ACTIVE',
  NOT_ALLOWED: 'NOT_ALLOWED',
  AUTHORIZATION_EXPIRED: 'AUTHORIZATION_EXPIRED',
  CREDENTIALS_UNREADABLE: 'CREDENTIALS_UNREADABLE',
  ZAP_BUSY: 'ZAP_BUSY',
  ZAP_IN_USE: 'ZAP_IN_USE',
  ZAP_ERROR: 'ZAP_ERROR',
  TARGET_UNREACHABLE: 'TARGET_UNREACHABLE',
  AI_UNAVAILABLE: 'AI_UNAVAILABLE',
  SCRIPT_REFUSED: 'SCRIPT_REFUSED',
  WORKER_LOST: 'WORKER_LOST',
  TIMED_OUT: 'TIMED_OUT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
} as const;
export type AuthTestReason = keyof typeof AuthTestReason;

export const AuthBlocker = {
  ZAP_NOT_READY: 'ZAP_NOT_READY',
  ZAP_NOT_SECURE: 'ZAP_NOT_SECURE',
  NETWORK_NOT_RESTRICTED: 'NETWORK_NOT_RESTRICTED',
  NO_LABORATORY: 'NO_LABORATORY',
  MISSING_ADD_ONS: 'MISSING_ADD_ONS',
  SCRIPT_TRANSFER_DISABLED: 'SCRIPT_TRANSFER_DISABLED',
} as const;
export type AuthBlocker = keyof typeof AuthBlocker;

export const AuthScriptStatus = {
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  APPROVED: 'APPROVED',
} as const;
export type AuthScriptStatus = keyof typeof AuthScriptStatus;
