import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import { RequirePermissions } from '../../core/auth/decorators';
import { AuditTrailService } from './audit-trail.service';
import { AuditLogDto, ListAuditLogsQueryDto } from './dto/audit-log.dto';

/** Read only: entries are written by what they describe, and never change. */
@ApiTags('Audit')
@ApiCookieAuth()
@Controller({ path: 'audit-logs', version: '1' })
@RequirePermissions({ auditLog: ['read'] })
export class AuditController {
  constructor(private readonly trail: AuditTrailService) {}

  @Get()
  @ApiOperation({
    summary: 'Audit trail, newest first. Filters are combined.',
    description:
      'resourceId gives the history of a resource, userId that of a user, projectId that of a project with its members.',
  })
  @ApiEnvelope(AuditLogDto, { list: true })
  @ApiErrors({ 400: 'VALIDATION_ERROR', 403: 'FORBIDDEN' })
  list(@Query() query: ListAuditLogsQueryDto): Promise<Paginated<AuditLogDto>> {
    return this.trail.list(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One entry.' })
  @ApiEnvelope(AuditLogDto)
  @ApiErrors({ 403: 'FORBIDDEN', 404: 'AUDIT_LOG_NOT_FOUND' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<AuditLogDto> {
    return this.trail.get(id);
  }
}
