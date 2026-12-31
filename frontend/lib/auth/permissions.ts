import type { GlobalRole, ProjectRole } from "@/lib/api/models";

export type Permission =
  | "user:manage"
  | "invitation:manage"
  | "project:manage"
  | "audit-log:read"
  | "security-policy:manage"
  | "system-health:read"
  | "target:manage"
  | "ai-settings:manage"
  | "zap:manage"
  | "finding:analyse";

const ADMINISTRATION: readonly Permission[] = [
  "user:manage",
  "invitation:manage",
  "project:manage",
  "audit-log:read",
  "security-policy:manage",
  "system-health:read",
  "target:manage",
  "ai-settings:manage",
  "zap:manage",
  "finding:analyse",
];

/**
 * The only place that links roles to abilities. It mirrors
 * `backend-next/src/core/auth/access-control.ts` and merely hides what the API
 * would refuse: the API decides.
 */
const ROLE_PERMISSIONS: Record<GlobalRole, readonly Permission[]> = {
  ADMIN: ADMINISTRATION,
  PENTESTER: ["finding:analyse"],
  VIEWER: [],
};

export const hasPermission = (
  role: GlobalRole,
  permission: Permission,
): boolean => ROLE_PERMISSIONS[role].includes(permission);

export const GLOBAL_ROLES = [
  "ADMIN",
  "PENTESTER",
  "VIEWER",
] as const satisfies readonly GlobalRole[];

export const PROJECT_ROLES = [
  "PENTESTER",
  "VIEWER",
] as const satisfies readonly ProjectRole[];

export const ROLE_DESCRIPTIONS: Record<GlobalRole, string> = {
  ADMIN: "manages users, projects and policies",
  PENTESTER: "works on their projects",
  VIEWER: "reads their projects",
};
