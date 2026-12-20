import type { GlobalRole } from "@/lib/api/models";

export type Permission =
  | "user:manage"
  | "invitation:manage"
  | "project:manage"
  | "audit-log:read"
  | "security-policy:manage"
  | "system-health:read";

const ADMINISTRATION: readonly Permission[] = [
  "user:manage",
  "invitation:manage",
  "project:manage",
  "audit-log:read",
  "security-policy:manage",
  "system-health:read",
];

/**
 * The only place that links roles to abilities. It mirrors
 * `backend-next/src/core/auth/access-control.ts` and merely hides what the API
 * would refuse: the API decides.
 */
const ROLE_PERMISSIONS: Record<GlobalRole, readonly Permission[]> = {
  ADMIN: ADMINISTRATION,
  PENTESTER: [],
  VIEWER: [],
};

export const hasPermission = (
  role: GlobalRole,
  permission: Permission,
): boolean => ROLE_PERMISSIONS[role].includes(permission);
