import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import {
  ApiEmptyEnvelope,
  ApiEnvelope,
  ApiErrors,
} from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import {
  CurrentUser,
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import {
  ApproveScopeDto,
  CreateTargetDto,
  ListTargetsQueryDto,
  UpdateTargetDto,
} from './dto/target.requests';
import { TargetDto, TargetSummaryDto } from './dto/target.responses';
import { TargetsService } from './targets.service';

const FORBIDDEN = { 403: 'FORBIDDEN, PROJECT_ACCESS_DENIED' };
const MISSING = {
  404: 'TARGET_NOT_FOUND, PROJECT_NOT_FOUND (also for a PRIVATE project of others)',
};
const ERRORS = { ...FORBIDDEN, ...MISSING };

/**
 * Reading needs access to the project. Changing needs ADMIN, its owner or a
 * PENTESTER member, and a project that is not archived: see ProjectAccessService.
 */
@ApiTags('Targets')
@ApiCookieAuth()
@Controller({ path: 'projects/:projectId/targets', version: '1' })
export class TargetsController {
  constructor(private readonly targets: TargetsService) {}

  @Get()
  @RequirePermissions({ target: ['read'] })
  @ApiOperation({
    summary: 'Targets of a project, without their scope.',
    description: 'For ADMIN, the owner and every member.',
  })
  @ApiEnvelope(TargetSummaryDto, { list: true })
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    ...FORBIDDEN,
    404: 'PROJECT_NOT_FOUND',
  })
  list(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Query() query: ListTargetsQueryDto,
  ): Promise<Paginated<TargetSummaryDto>> {
    return this.targets.list(user, projectId, query);
  }

  @Post()
  @RequirePermissions({ target: ['configure'], scope: ['configure'] })
  @ApiOperation({
    summary: 'Declare an application to test.',
    description:
      'For ADMIN, the owner and PENTESTER members. Nothing is sent to its address. The scope waits for an approval.',
  })
  @ApiEnvelope(TargetDto, { status: 201 })
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    ...FORBIDDEN,
    404: 'PROJECT_NOT_FOUND',
    409: 'TARGET_ALREADY_EXISTS, PROJECT_ARCHIVED',
  })
  create(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Body() dto: CreateTargetDto,
  ): Promise<TargetDto> {
    return this.targets.create(user, projectId, dto);
  }

  @Get(':id')
  @RequirePermissions({ target: ['read'], scope: ['read'] })
  @ApiOperation({
    summary: 'One target, with its scope.',
    description: 'For ADMIN, the owner and every member.',
  })
  @ApiEnvelope(TargetDto)
  @ApiErrors(ERRORS)
  get(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TargetDto> {
    return this.targets.get(user, projectId, id);
  }

  @Patch(':id')
  @RequirePermissions({ target: ['configure'], scope: ['configure'] })
  @ApiOperation({
    summary: 'Change the given fields.',
    description:
      'For ADMIN, the owner and PENTESTER members. Another address, environment or scope withdraws the approval.',
  })
  @ApiEnvelope(TargetDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    ...ERRORS,
    409: 'TARGET_ALREADY_EXISTS, TARGET_ARCHIVED, PROJECT_ARCHIVED',
  })
  update(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTargetDto,
  ): Promise<TargetDto> {
    return this.targets.update(user, projectId, id, dto);
  }

  @Post(':id/scope/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ scope: ['approve'] })
  @ApiOperation({
    summary: 'Approve the scope that was read.',
    description:
      'For ADMIN and the owner of the project, which needs an authorisation reference and a testing period that is not over.',
  })
  @ApiEnvelope(TargetDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    ...ERRORS,
    409: 'TARGET_SCOPE_CHANGED, TARGET_AUTHORIZATION_INCOMPLETE, TARGET_ARCHIVED, PROJECT_ARCHIVED',
  })
  approveScope(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { scopeRevision }: ApproveScopeDto,
  ): Promise<TargetDto> {
    return this.targets.approveScope(user, projectId, id, scopeRevision);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ target: ['configure'] })
  @ApiOperation({
    summary: 'Make a target read-only.',
    description: 'For ADMIN, the owner and PENTESTER members.',
  })
  @ApiEnvelope(TargetDto)
  @ApiErrors({ ...ERRORS, 409: 'TARGET_ARCHIVED, PROJECT_ARCHIVED' })
  archive(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TargetDto> {
    return this.targets.archive(user, projectId, id);
  }

  @Post(':id/unarchive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ target: ['configure'] })
  @ApiOperation({
    summary: 'Use an archived target again.',
    description: 'For ADMIN, the owner and PENTESTER members.',
  })
  @ApiEnvelope(TargetDto)
  @ApiErrors({ ...ERRORS, 409: 'TARGET_NOT_ARCHIVED, PROJECT_ARCHIVED' })
  unarchive(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TargetDto> {
    return this.targets.unarchive(user, projectId, id);
  }

  @Delete(':id')
  @RequirePermissions({ target: ['delete'] })
  @ApiOperation({ summary: 'Delete a target. Can be restored. ADMIN only.' })
  @ApiEmptyEnvelope()
  @ApiErrors({ ...ERRORS, 409: 'PROJECT_ARCHIVED' })
  remove(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.targets.softDelete(user, projectId, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ target: ['delete'] })
  @ApiOperation({ summary: 'Restore a deleted target. ADMIN only.' })
  @ApiEnvelope(TargetDto)
  @ApiErrors({ ...ERRORS, 409: 'TARGET_ALREADY_EXISTS, PROJECT_ARCHIVED' })
  restore(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<TargetDto> {
    return this.targets.restore(user, projectId, id);
  }

  @Delete(':id/permanent')
  @RequirePermissions({ target: ['delete'] })
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Permanently remove a deleted target. ADMIN only.',
  })
  @ApiEmptyEnvelope()
  @ApiErrors({
    403: 'FORBIDDEN, SESSION_NOT_FRESH',
    ...MISSING,
    409: 'NOT_SOFT_DELETED, PROJECT_ARCHIVED',
  })
  removePermanently(
    @CurrentUser() user: Principal,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.targets.deletePermanently(user, projectId, id);
  }
}
