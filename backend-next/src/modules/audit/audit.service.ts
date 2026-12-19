import { Injectable, Logger } from '@nestjs/common';
import { getRequestContext } from '../../common/context/request-context';
import { redactObject } from '../../core/logging/redaction';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  AuditOutcome,
  type GlobalRole,
  type Prisma,
} from '../../generated/prisma/client';
import type { AuditAction, AuditResource } from './audit.constants';

export interface AuditEvent {
  action: AuditAction;
  resourceType: AuditResource;
  resourceId?: string | null;
  outcome?: AuditOutcome;
  /** Defaults to the caller of the current request. */
  actor?: { userId: string; email: string; role: GlobalRole };
  targetUserId?: string | null;
  projectId?: string | null;
  metadata?: Record<string, unknown>;
}

/** The part of a Prisma client, or of a transaction, that this service needs. */
type AuditWriter = Pick<Prisma.TransactionClient, 'auditLog'>;

/** Appends to the audit trail. The table rejects every other kind of write. */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Writes inside the caller's transaction: the action and its audit entry
   * succeed or fail together. Use it for every business mutation.
   */
  async record(event: AuditEvent, tx: AuditWriter): Promise<void> {
    const context = getRequestContext();
    const actor = event.actor ?? context?.principal;
    await tx.auditLog.create({
      data: {
        action: event.action,
        outcome: event.outcome ?? AuditOutcome.SUCCESS,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        actorId: actor?.userId,
        actorEmail: actor?.email,
        actorRole: actor?.role,
        targetUserId: event.targetUserId,
        projectId: event.projectId,
        ipAddress: context?.ipAddress,
        userAgent: context?.userAgent,
        requestId: context?.requestId,
        correlationId: context?.correlationId,
        metadata:
          event.metadata &&
          (redactObject(event.metadata) as Prisma.InputJsonObject),
      },
      select: { id: true },
    });
  }

  /**
   * For events observed after the fact (sign-ins, denials). Cannot undo what
   * already happened, so a failure is logged as an error instead of thrown.
   */
  async observe(event: AuditEvent): Promise<void> {
    try {
      await this.record(event, this.prisma.unscoped);
    } catch (err) {
      this.logger.error(
        { err, eventType: 'audit.write_failed', action: event.action },
        'Audit entry could not be written',
      );
    }
  }
}
