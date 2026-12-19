import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import {
  Paginated,
  PaginationQueryDto,
  toSkipTake,
} from '../../common/http/pagination';
import { RequirePermissions } from '../../core/auth/decorators';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { AuditLog } from '../../generated/prisma/client';
import { AuditAction } from './audit.constants';

class ListAuditLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AuditAction })
  @IsOptional()
  @IsEnum(AuditAction)
  action?: AuditAction;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  actorId?: string;
}

@ApiTags('Audit')
@ApiCookieAuth()
@Controller({ path: 'audit-logs', version: '1' })
export class AuditController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermissions({ auditLog: ['read'] })
  async list(
    @Query() query: ListAuditLogsQueryDto,
  ): Promise<Paginated<AuditLog>> {
    const where = { action: query.action, actorId: query.actorId };
    const [items, total] = await Promise.all([
      this.prisma.db.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toSkipTake(query),
      }),
      this.prisma.db.auditLog.count({ where }),
    ]);
    return new Paginated(items, total, query);
  }
}
