import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppError } from '../../../common/errors/app-error';
import { ErrorCode } from '../../../common/errors/error-codes';
import { AuditOutcome } from '../../../generated/prisma/enums';
import { AuditAction } from '../../../modules/audit/audit.constants';
import { AuditService } from '../../../modules/audit/audit.service';
import { hasPermission, type PermissionRequest } from '../access-control';
import { IS_PUBLIC, PERMISSIONS } from '../decorators';

/** Global: a route that declares no permission is closed, not open. */
@Injectable()
export class PermissionsGuard implements CanActivate {
  private readonly logger = new Logger(PermissionsGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      return true;
    }

    const required = this.reflector.getAllAndOverride<
      PermissionRequest | undefined
    >(PERMISSIONS, targets);
    const route = `${context.getClass().name}.${context.getHandler().name}`;
    if (required) {
      const req = context.switchToHttp().getRequest<Request>();
      const role = req.context.principal?.role;
      const anyRole = Object.keys(required).length === 0;
      if (role && (anyRole || hasPermission(role, required))) return true;
    } else {
      this.logger.error(
        { eventType: 'auth.undeclared_permissions', route },
        'Route declares neither @RequirePermissions nor @AnyRole',
      );
    }

    await this.audit.observe({
      action: AuditAction.ACCESS_DENIED,
      outcome: AuditOutcome.DENIED,
      resourceType: 'route',
      resourceId: route,
      metadata: { required },
    });
    throw new AppError(
      ErrorCode.FORBIDDEN,
      'You are not allowed to perform this action.',
      HttpStatus.FORBIDDEN,
    );
  }
}
