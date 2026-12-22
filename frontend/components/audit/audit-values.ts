import type { AuditAction, AuditOutcome, AuditResource } from "@/lib/api/models";

/**
 * Every value of an enumeration of the API. The compiler refuses the record
 * when the API adds or removes one.
 */
const valuesOf = <Value extends string>(record: Record<Value, true>) =>
  Object.keys(record) as Value[];

export const AUDIT_OUTCOMES = valuesOf<AuditOutcome>({
  SUCCESS: true,
  FAILURE: true,
  DENIED: true,
});

export const AUDIT_RESOURCES = valuesOf<AuditResource>({
  auth: true,
  session: true,
  user: true,
  route: true,
  invitation: true,
  project: true,
  security_policy: true,
  ai_provider: true,
  ai_model: true,
  ai_profile: true,
  ai_policy: true,
});

export const AUDIT_ACTIONS = valuesOf<AuditAction>({
  LOGIN_SUCCESS: true,
  LOGIN_FAILED: true,
  ACCOUNT_LOCKED: true,
  LOGOUT: true,
  SESSION_REVOKED: true,
  SESSION_TERMINATED: true,
  REAUTHENTICATED: true,
  REAUTHENTICATION_FAILED: true,
  ACCESS_DENIED: true,
  MFA_ENABLED: true,
  MFA_DISABLED: true,
  MFA_FAILED: true,
  MFA_RESET: true,
  MFA_BACKUP_CODES_REGENERATED: true,
  PASSKEY_ADDED: true,
  PASSKEY_REMOVED: true,
  EMAIL_VERIFIED: true,
  EMAIL_CHANGE_REQUESTED: true,
  EMAIL_CHANGED: true,
  PASSWORD_CHANGED: true,
  PASSWORD_RESET_REQUESTED: true,
  PASSWORD_RESET: true,
  ACCOUNT_CREATED: true,
  ACCOUNT_UPDATED: true,
  ACCOUNT_SUSPENDED: true,
  ACCOUNT_REACTIVATED: true,
  ACCOUNT_DELETED: true,
  ACCOUNT_RESTORED: true,
  ACCOUNT_PERMANENTLY_DELETED: true,
  ROLE_CHANGED: true,
  SECURITY_POLICY_UPDATED: true,
  INVITATION_CREATED: true,
  INVITATION_RESENT: true,
  INVITATION_REVOKED: true,
  INVITATION_ACCEPTED: true,
  INVITATION_REFUSED: true,
  INVITATION_DELIVERY_FAILED: true,
  PROJECT_CREATED: true,
  PROJECT_UPDATED: true,
  PROJECT_OWNER_CHANGED: true,
  PROJECT_ARCHIVED: true,
  PROJECT_UNARCHIVED: true,
  PROJECT_DELETED: true,
  PROJECT_RESTORED: true,
  PROJECT_PERMANENTLY_DELETED: true,
  PROJECT_MEMBER_ADDED: true,
  PROJECT_MEMBER_ROLE_CHANGED: true,
  PROJECT_MEMBER_REMOVED: true,
  AI_PROVIDER_CREATED: true,
  AI_PROVIDER_UPDATED: true,
  AI_PROVIDER_TESTED: true,
  AI_MODEL_CREATED: true,
  AI_MODEL_UPDATED: true,
  AI_PROFILE_UPDATED: true,
  AI_POLICY_UPDATED: true,
});
