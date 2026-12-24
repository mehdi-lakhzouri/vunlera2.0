import { GlobalRole } from '../../generated/prisma/enums';
import { hasPermission, type PermissionRequest } from './access-control';

/** [permission, ADMIN, PENTESTER, VIEWER] */
const matrix: [PermissionRequest, boolean, boolean, boolean][] = [
  [{ user: ['create'] }, true, false, false],
  [{ invitation: ['create'] }, true, false, false],
  [{ invitation: ['read'] }, true, false, false],
  [{ invitation: ['revoke'] }, true, false, false],
  [{ project: ['create'] }, true, false, false],
  [{ project: ['manage-members'] }, true, false, false],
  [{ project: ['read'] }, true, true, true],
  [{ target: ['configure'] }, true, true, false],
  [{ target: ['delete'] }, true, false, false],
  [{ scope: ['configure'] }, true, true, false],
  [{ scope: ['approve'] }, true, true, false],
  [{ authProfile: ['read'] }, true, true, false],
  [{ authProfile: ['configure'] }, true, true, false],
  [{ authProfile: ['delete'] }, true, false, false],
  [{ passiveScan: ['execute'] }, true, true, false],
  [{ activeScan: ['request'] }, true, true, false],
  [{ activeScan: ['approve'] }, true, false, false],
  [{ scanPolicy: ['manage'] }, true, false, false],
  [{ guardrail: ['publish'] }, true, false, false],
  [{ finding: ['read'] }, true, true, true],
  [{ finding: ['validate'] }, true, true, false],
  [{ aiAgent: ['execute'] }, true, true, false],
  [{ report: ['read'] }, true, true, true],
  [{ report: ['generate'] }, true, true, false],
  [{ auditLog: ['read'] }, true, false, false],
  [{ systemSettings: ['manage'] }, true, false, false],
  [{ zap: ['read'] }, true, true, true],
  [{ zap: ['manage'] }, true, false, false],
];

describe('permission matrix', () => {
  it.each(matrix)('%j', (permission, admin, pentester, viewer) => {
    expect(hasPermission(GlobalRole.ADMIN, permission)).toBe(admin);
    expect(hasPermission(GlobalRole.PENTESTER, permission)).toBe(pentester);
    expect(hasPermission(GlobalRole.VIEWER, permission)).toBe(viewer);
  });

  it('needs every requested permission, not just one', () => {
    expect(
      hasPermission(GlobalRole.PENTESTER, {
        activeScan: ['request', 'approve'],
      }),
    ).toBe(false);
  });

  it('gives impersonation to nobody', () => {
    const request = { user: ['impersonate'] } as unknown as PermissionRequest;
    expect(hasPermission(GlobalRole.ADMIN, request)).toBe(false);
  });
});
