import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { Paginated, toSkipTake } from '../../common/http/pagination';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import {
  AUDIT_LOG_VIEW,
  type AuditLogDto,
  type ListAuditLogsQueryDto,
} from './dto/audit-log.dto';

/** Reads the audit trail. AuditService writes it. */
@Injectable()
export class AuditTrailService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: ListAuditLogsQueryDto): Promise<Paginated<AuditLogDto>> {
    const { userId } = query;
    const where: Prisma.AuditLogWhereInput = {
      action: { in: query.action },
      outcome: query.outcome,
      resourceType: query.resourceType,
      resourceId: query.resourceId,
      actorId: query.actorId,
      targetUserId: query.targetUserId,
      projectId: query.projectId,
      requestId: query.requestId,
      correlationId: query.correlationId,
      createdAt: { gte: query.from, lt: query.to },
      OR: userId ? [{ actorId: userId }, { targetUserId: userId }] : undefined,
    };
    const { sortOrder } = query;
    const [items, total] = await Promise.all([
      this.prisma.db.auditLog.findMany({
        where,
        select: AUDIT_LOG_VIEW,
        orderBy: [{ createdAt: sortOrder }, { id: sortOrder }],
        ...toSkipTake(query),
      }),
      this.prisma.db.auditLog.count({ where }),
    ]);
    return new Paginated(items, total, query);
  }

  async get(id: string): Promise<AuditLogDto> {
    const log = await this.prisma.db.auditLog.findUnique({
      where: { id },
      select: AUDIT_LOG_VIEW,
    });
    if (!log) {
      throw new AppError(
        ErrorCode.AUDIT_LOG_NOT_FOUND,
        'Audit entry not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return log;
  }
}
