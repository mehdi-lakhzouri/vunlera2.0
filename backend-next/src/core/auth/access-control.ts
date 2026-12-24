import { createAccessControl } from 'better-auth/plugins/access';
import { GlobalRole } from '../../generated/prisma/enums';

/**
 * Global permissions. `user` and `session` use the action names of the Better
 * Auth Admin plugin. Impersonation is absent on purpose: an admin acting as
 * someone else would defeat the audit trail and the separation of duties.
 *
 * For PENTESTER and VIEWER these are necessary but not sufficient: access to a
 * given project is decided by ProjectAccessService.
 */
const statements = {
  user: [
    'create',
    'list',
    'get',
    'update',
    'set-role',
    'set-email',
    'set-password',
    'ban',
    'delete',
  ],
  session: ['list', 'revoke', 'delete'],
  invitation: ['create', 'read', 'revoke'],
  project: ['create', 'read', 'update', 'delete', 'manage-members'],
  target: ['read', 'configure', 'delete'],
  scope: ['read', 'configure', 'approve'],
  authProfile: ['read', 'configure', 'delete'],
  passiveScan: ['read', 'execute'],
  activeScan: ['read', 'request', 'approve'],
  scanPolicy: ['manage'],
  guardrail: ['publish'],
  finding: ['read', 'validate'],
  aiAgent: ['execute'],
  report: ['read', 'generate'],
  auditLog: ['read'],
  systemSettings: ['manage'],
  aiSettings: ['read', 'manage'],
  zap: ['read', 'manage'],
} as const;

type Statements = typeof statements;

export type PermissionRequest = {
  [Resource in keyof Statements]?: Statements[Resource][number][];
};

export const accessControl = createAccessControl(statements);

const viewer = {
  project: ['read'],
  target: ['read'],
  scope: ['read'],
  passiveScan: ['read'],
  activeScan: ['read'],
  finding: ['read'],
  report: ['read'],
  // The summary only: which model serves which task.
  aiSettings: ['read'],
  // Whether ZAP is available, what it can do, and the catalog of its rules.
  zap: ['read'],
} satisfies PermissionRequest;

const pentester = {
  project: ['read'],
  target: ['read', 'configure'],
  // Approving is for the owner of the project: TargetsService checks it.
  scope: ['read', 'configure', 'approve'],
  authProfile: ['read', 'configure'],
  passiveScan: ['read', 'execute'],
  activeScan: ['read', 'request'],
  finding: ['read', 'validate'],
  aiAgent: ['execute'],
  report: ['read', 'generate'],
  aiSettings: ['read'],
  zap: ['read'],
} satisfies PermissionRequest;

const admin = {
  ...pentester,
  user: [...statements.user],
  session: [...statements.session],
  invitation: [...statements.invitation],
  project: [...statements.project],
  target: [...statements.target],
  authProfile: [...statements.authProfile],
  // An admin may request and approve, but never approve their own request.
  // That rule needs the request itself and belongs to the scan module.
  activeScan: [...statements.activeScan],
  scanPolicy: ['manage'],
  guardrail: ['publish'],
  auditLog: ['read'],
  systemSettings: ['manage'],
  aiSettings: [...statements.aiSettings],
  zap: [...statements.zap],
} satisfies PermissionRequest;

export const roles = {
  [GlobalRole.ADMIN]: accessControl.newRole(admin),
  [GlobalRole.PENTESTER]: accessControl.newRole(pentester),
  [GlobalRole.VIEWER]: accessControl.newRole(viewer),
};

/** Default deny: anything the role does not list is refused. */
export const hasPermission = (
  role: GlobalRole,
  request: PermissionRequest,
): boolean => roles[role].authorize(request).success;
