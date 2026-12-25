import { Param, ParseUUIDPipe } from '@nestjs/common';
import { RequirePermissions } from '../../core/auth/decorators';

/** What the controllers of the scans share. */
export const SCANS_PATH = 'projects/:projectId/targets/:targetId/scans';

export const READ = {
  400: 'VALIDATION_ERROR',
  403: 'FORBIDDEN, PROJECT_ACCESS_DENIED',
  404: 'NOT_FOUND, TARGET_NOT_FOUND, PROJECT_NOT_FOUND',
  503: 'AI_SERVICE_UNAVAILABLE',
};
export const CLOSED = 'CONFLICT, TARGET_ARCHIVED, PROJECT_ARCHIVED';
export const WRITE = { ...READ, 409: CLOSED };

export const ProjectId = () => Param('projectId', ParseUUIDPipe);
export const TargetId = () => Param('targetId', ParseUUIDPipe);
export const Id = () => Param('id', ParseUUIDPipe);

/** For ADMIN, the owner and PENTESTER members. */
export const Prepare = () => RequirePermissions({ passiveScan: ['execute'] });
export const Read = () => RequirePermissions({ passiveScan: ['read'] });
