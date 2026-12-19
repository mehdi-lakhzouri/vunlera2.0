import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';
import type { Principal } from '../../common/context/request-context';
import type { PermissionRequest } from './access-control';

export const IS_PUBLIC = 'auth:public';
export const PERMISSIONS = 'auth:permissions';
export const ALLOW_PENDING_MFA = 'auth:allow-pending-mfa';
export const FRESH_SESSION = 'auth:fresh-session';

/** No session needed. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Requires all listed global permissions. */
export const RequirePermissions = (request: PermissionRequest) =>
  SetMetadata(PERMISSIONS, request);

/** Any signed-in user. Handlers must declare this or RequirePermissions. */
export const AnyRole = () => SetMetadata(PERMISSIONS, {});

/** Reachable before MFA enrolment or step-up is complete. */
export const AllowPendingMfa = () => SetMetadata(ALLOW_PENDING_MFA, true);

/** Critical action: the user must have signed in within the last minutes. */
export const RequireFreshSession = () => SetMetadata(FRESH_SESSION, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): Principal => {
    const { principal } = context.switchToHttp().getRequest<Request>().context;
    if (!principal) throw new Error('@CurrentUser() used on a public route');
    return principal;
  },
);
