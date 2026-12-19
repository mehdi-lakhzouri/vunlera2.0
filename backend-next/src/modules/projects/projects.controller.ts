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
  Put,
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
  AddMembersDto,
  CreateProjectDto,
  ListMembersQueryDto,
  ListProjectsQueryDto,
  TransferOwnershipDto,
  UpdateMemberDto,
  UpdateProjectDto,
} from './dto/project.requests';
import {
  ProjectDto,
  ProjectMemberDto,
  ProjectSummaryDto,
} from './dto/project.responses';
import { ProjectMembersService } from './project-members.service';
import { ProjectsService } from './projects.service';

const READ_ERRORS = {
  403: 'FORBIDDEN, PROJECT_ACCESS_DENIED',
  404: 'PROJECT_NOT_FOUND (also for a PRIVATE project of others)',
};

/**
 * Reading needs access to the project, see ProjectAccessService. Managing
 * projects and members is for ADMIN.
 */
@ApiTags('Projects')
@ApiCookieAuth()
@Controller({ path: 'projects', version: '1' })
export class ProjectsController {
  constructor(
    private readonly projects: ProjectsService,
    private readonly members: ProjectMembersService,
  ) {}

  @Get()
  @RequirePermissions({ project: ['read'] })
  @ApiOperation({
    summary: 'Projects visible to the caller.',
    description:
      'ADMIN sees all. Others see their own, those they belong to, and a summary of INTERNAL ones.',
  })
  @ApiEnvelope(ProjectSummaryDto, { list: true })
  @ApiErrors({ 400: 'VALIDATION_ERROR', 403: 'FORBIDDEN' })
  list(
    @CurrentUser() user: Principal,
    @Query() query: ListProjectsQueryDto,
  ): Promise<Paginated<ProjectSummaryDto>> {
    return this.projects.list(user, query);
  }

  @Post()
  @RequirePermissions({ project: ['create'] })
  @ApiOperation({ summary: 'Create a project.' })
  @ApiEnvelope(ProjectDto, { status: 201 })
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    403: 'FORBIDDEN',
    409: 'PROJECT_NAME_TAKEN, PROJECT_OWNER_NOT_ELIGIBLE',
  })
  create(
    @CurrentUser() user: Principal,
    @Body() dto: CreateProjectDto,
  ): Promise<ProjectDto> {
    return this.projects.create(user, dto);
  }

  @Get(':id')
  @RequirePermissions({ project: ['read'] })
  @ApiOperation({ summary: 'One project, for its owner, members and ADMIN.' })
  @ApiEnvelope(ProjectDto)
  @ApiErrors(READ_ERRORS)
  get(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProjectDto> {
    return this.projects.get(user, id);
  }

  @Patch(':id')
  @RequirePermissions({ project: ['update'] })
  @ApiOperation({
    summary: 'Change the given fields. Null clears a nullable field.',
  })
  @ApiEnvelope(ProjectDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    403: 'FORBIDDEN',
    404: 'PROJECT_NOT_FOUND',
    409: 'PROJECT_ARCHIVED, PROJECT_NAME_TAKEN',
  })
  update(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProjectDto,
  ): Promise<ProjectDto> {
    return this.projects.update(user, id, dto);
  }

  @Put(':id/owner')
  @RequirePermissions({ project: ['update'] })
  @ApiOperation({
    summary: 'Transfer ownership.',
    description:
      'The previous owner loses access, unless ADMIN or added as a member.',
  })
  @ApiEnvelope(ProjectDto)
  @ApiErrors({
    403: 'FORBIDDEN',
    404: 'PROJECT_NOT_FOUND',
    409: 'PROJECT_ARCHIVED, PROJECT_OWNER_NOT_ELIGIBLE',
  })
  transferOwnership(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { ownerId }: TransferOwnershipDto,
  ): Promise<ProjectDto> {
    return this.projects.transferOwnership(user, id, ownerId);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ project: ['update'] })
  @ApiOperation({ summary: 'Make a project read-only.' })
  @ApiEnvelope(ProjectDto)
  @ApiErrors({ 404: 'PROJECT_NOT_FOUND', 409: 'PROJECT_ARCHIVED' })
  archive(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProjectDto> {
    return this.projects.archive(user, id);
  }

  @Post(':id/unarchive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ project: ['update'] })
  @ApiOperation({ summary: 'Make an archived project ACTIVE again.' })
  @ApiEnvelope(ProjectDto)
  @ApiErrors({ 404: 'PROJECT_NOT_FOUND', 409: 'PROJECT_NOT_ARCHIVED' })
  unarchive(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProjectDto> {
    return this.projects.unarchive(user, id);
  }

  @Delete(':id')
  @RequirePermissions({ project: ['delete'] })
  @ApiOperation({ summary: 'Delete a project. Can be restored.' })
  @ApiEmptyEnvelope()
  @ApiErrors({ 403: 'FORBIDDEN', 404: 'PROJECT_NOT_FOUND' })
  remove(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.projects.softDelete(user, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ project: ['delete'] })
  @ApiOperation({ summary: 'Restore a deleted project.' })
  @ApiEnvelope(ProjectDto)
  @ApiErrors({ 404: 'PROJECT_NOT_FOUND', 409: 'PROJECT_NAME_TAKEN' })
  restore(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ProjectDto> {
    return this.projects.restore(user, id);
  }

  @Delete(':id/permanent')
  @RequirePermissions({ project: ['delete'] })
  @RequireFreshSession()
  @ApiOperation({ summary: 'Permanently remove a deleted project.' })
  @ApiEmptyEnvelope()
  @ApiErrors({
    403: 'FORBIDDEN, SESSION_NOT_FRESH',
    404: 'PROJECT_NOT_FOUND',
    409: 'NOT_SOFT_DELETED',
  })
  removePermanently(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.projects.deletePermanently(id);
  }

  // ── Members ───────────────────────────────────────────────────────────────

  @Get(':id/members')
  @RequirePermissions({ project: ['read'] })
  @ApiOperation({ summary: 'Members of a project, besides its owner.' })
  @ApiEnvelope(ProjectMemberDto, { list: true })
  @ApiErrors(READ_ERRORS)
  listMembers(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListMembersQueryDto,
  ): Promise<Paginated<ProjectMemberDto>> {
    return this.members.list(user, id, query);
  }

  @Post(':id/members')
  @RequirePermissions({ project: ['manage-members'] })
  @ApiOperation({ summary: 'Add up to 50 members, all or nothing.' })
  @ApiEnvelope(ProjectMemberDto, { status: 201, list: true })
  @ApiErrors({
    400: 'VALIDATION_ERROR, PROJECT_ROLE_EXCEEDS_GLOBAL_ROLE',
    403: 'FORBIDDEN',
    404: 'PROJECT_NOT_FOUND',
    409: 'PROJECT_ARCHIVED, PROJECT_MEMBER_EXISTS, USER_NOT_ASSIGNABLE',
  })
  addMembers(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { members }: AddMembersDto,
  ): Promise<ProjectMemberDto[]> {
    return this.members.add(user, id, members);
  }

  @Patch(':id/members/:userId')
  @RequirePermissions({ project: ['manage-members'] })
  @ApiOperation({ summary: 'Change the role of a member.' })
  @ApiEnvelope(ProjectMemberDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR, PROJECT_ROLE_EXCEEDS_GLOBAL_ROLE',
    404: 'PROJECT_NOT_FOUND, PROJECT_MEMBER_NOT_FOUND',
    409: 'PROJECT_ARCHIVED',
  })
  updateMember(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() { role }: UpdateMemberDto,
  ): Promise<ProjectMemberDto> {
    return this.members.changeRole(user, id, userId, role);
  }

  @Delete(':id/members/:userId')
  @RequirePermissions({ project: ['manage-members'] })
  @ApiOperation({ summary: 'Remove a member. Their access ends at once.' })
  @ApiEmptyEnvelope()
  @ApiErrors({
    404: 'PROJECT_NOT_FOUND, PROJECT_MEMBER_NOT_FOUND',
    409: 'PROJECT_ARCHIVED',
  })
  removeMember(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<void> {
    return this.members.remove(user, id, userId);
  }
}
