import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { lockRow } from '../../core/prisma/lock';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  GlobalRole,
  NotificationSeverity,
  type Prisma,
} from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { changesBetween } from '../audit/changes';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import {
  POLICY_VIEW,
  type SecurityPolicyDto,
  type UpdateSecurityPolicyDto,
} from './dto/security-policy.dto';

/**
 * Configuration of the rules that SessionPolicyService applies. It reads them
 * on every request, so a change also reaches the sessions already open.
 */
@Injectable()
export class SecurityPoliciesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  list(): Promise<SecurityPolicyDto[]> {
    return this.prisma.db.authenticationPolicy.findMany({
      select: POLICY_VIEW,
      orderBy: { role: 'asc' },
    });
  }

  async update(
    actor: Principal,
    role: GlobalRole,
    dto: UpdateSecurityPolicyDto,
  ): Promise<SecurityPolicyDto> {
    if (role === GlobalRole.ADMIN && dto.mfaRequired === false) {
      throw new AppError(
        ErrorCode.MFA_REQUIRED_BY_POLICY,
        'Administrators always need a second factor.',
        HttpStatus.CONFLICT,
      );
    }
    return this.prisma.unscoped.$transaction(async (tx) => {
      await lockRow(tx, 'authentication_policies', role);
      const policy = await tx.authenticationPolicy.findUniqueOrThrow({
        where: { role },
      });
      const idle = dto.idleTimeoutMinutes ?? policy.idleTimeoutMinutes;
      const max = dto.sessionMaxMinutes ?? policy.sessionMaxMinutes;
      if (idle > max) {
        throw new AppError(
          ErrorCode.VALIDATION_ERROR,
          'Request validation failed.',
          HttpStatus.BAD_REQUEST,
          [
            {
              field: 'idleTimeoutMinutes',
              messages: [
                `idleTimeoutMinutes (${idle}) must not exceed sessionMaxMinutes (${max})`,
              ],
            },
          ],
        );
      }
      const changes = changesBetween(policy, { ...dto });
      if (Object.keys(changes).length > 0) {
        await tx.authenticationPolicy.update({
          where: { role },
          data: { ...dto, updatedById: actor.userId },
          select: { role: true },
        });
        await this.audit.record(
          {
            action: AuditAction.SECURITY_POLICY_UPDATED,
            resourceType: 'security_policy',
            resourceId: role,
            metadata: { changes },
          },
          tx,
        );
        await this.notifyAdmins(tx, actor, role);
      }
      return tx.authenticationPolicy.findUniqueOrThrow({
        where: { role },
        select: POLICY_VIEW,
      });
    });
  }

  /** A weaker policy must not go unnoticed by the other administrators. */
  private async notifyAdmins(
    tx: Prisma.TransactionClient,
    actor: Principal,
    role: GlobalRole,
  ): Promise<void> {
    const admins = await tx.user.findMany({
      where: {
        role: GlobalRole.ADMIN,
        banned: false,
        deletedAt: null,
        id: { not: actor.userId },
      },
      select: { id: true },
    });
    await this.notifications.createMany(
      admins.map(({ id }) => ({
        type: NotificationType.SECURITY_POLICY_UPDATED,
        severity: NotificationSeverity.WARNING,
        recipientId: id,
        actorId: actor.userId,
        title: 'Security policy changed',
        message: `${actor.name} changed the authentication policy of ${role}.`,
        entityType: 'security_policy',
        entityId: role,
      })),
      tx,
    );
  }
}
