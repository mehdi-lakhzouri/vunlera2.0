import {
  applyDecorators,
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
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import {
  type Paginated,
  PaginationQueryDto,
} from '../../common/http/pagination';
import {
  CurrentUser,
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import type { ForwardedBody } from '../ai/audited-calls.service';
import { AuditAction } from '../audit/audit.constants';
import type { Place } from '../targets/target-access';
import { AuthProfilesService } from './auth-profiles.service';
import { ListAuthProfilesQueryDto } from './dto/auth-profile.query';
import {
  ApproveAuthScriptDto,
  AuthCredentialsDto,
  CreateAuthProfileDto,
  DuplicateAuthProfileDto,
  UpdateAuthProfileDto,
} from './dto/auth-profile.requests';
import {
  AuthCapabilitiesDto,
  AuthProfileDto,
  AuthScriptDto,
  AuthTestDto,
} from './dto/auth-profile.responses';

const READ = {
  400: 'BAD_REQUEST',
  403: 'FORBIDDEN, PROJECT_ACCESS_DENIED',
  404: 'NOT_FOUND, TARGET_NOT_FOUND, PROJECT_NOT_FOUND',
  503: 'AI_SERVICE_UNAVAILABLE',
};
const CLOSED = 'CONFLICT, TARGET_ARCHIVED, PROJECT_ARCHIVED';
const WRITE = { ...READ, 400: 'VALIDATION_ERROR', 409: CLOSED };

const ProjectId = () => Param('projectId', ParseUUIDPipe);
const TargetId = () => Param('targetId', ParseUUIDPipe);
const Id = () => Param('id', ParseUUIDPipe);

/** For ADMIN, the owner and PENTESTER members. */
const Manage = () => RequirePermissions({ authProfile: ['configure'] });
const Read = () => RequirePermissions({ authProfile: ['read'] });

/** A change without a body, which answers with the profile. */
const Action = (summary: string) =>
  applyDecorators(
    HttpCode(HttpStatus.OK),
    ApiOperation({ summary }),
    ApiEnvelope(AuthProfileDto),
    ApiErrors(WRITE),
  );

/**
 * Reading needs access to the project; a global VIEWER has none here. Changing and
 * testing need ADMIN, the owner or a PENTESTER member. No answer holds a credential.
 */
@ApiTags('Authentication profiles')
@ApiCookieAuth()
@ApiParam({ name: 'projectId', format: 'uuid' })
@ApiParam({ name: 'targetId', format: 'uuid' })
@Controller({
  path: 'projects/:projectId/targets/:targetId/auth-profiles',
  version: '1',
})
export class AuthProfilesController {
  constructor(private readonly profiles: AuthProfilesService) {}

  @Get()
  @Read()
  @ApiOperation({ summary: 'Search the profiles of a target, by name.' })
  @ApiEnvelope(AuthProfileDto, { list: true })
  @ApiErrors({ ...READ, 400: 'VALIDATION_ERROR' })
  list(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Query() query: ListAuthProfilesQueryDto,
  ): Promise<Paginated<AuthProfileDto>> {
    return this.profiles.list(user, { projectId, targetId }, query);
  }

  @Post()
  @Manage()
  @ApiOperation({
    summary: 'Describe how ZAP signs in.',
    description:
      'Nothing is sent to the application. The addresses must be in the scope of the target.',
  })
  @ApiBody({ type: CreateAuthProfileDto })
  @ApiEnvelope(AuthProfileDto, { status: 201 })
  @ApiErrors(WRITE)
  create(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Body() body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    return this.profiles.create(user, { projectId, targetId }, body);
  }

  // Before :id, which would take this name for an identifier.
  @Get('capabilities')
  @Read()
  @ApiOperation({
    summary: 'Which methods can be tested, and what is missing.',
    description: 'From the last check of ZAP. A profile can always be written.',
  })
  @ApiEnvelope(AuthCapabilitiesDto)
  @ApiErrors(READ)
  capabilities(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
  ): Promise<AuthCapabilitiesDto> {
    return this.profiles.capabilities(user, { projectId, targetId });
  }

  @Get(':id')
  @Read()
  @ApiOperation({ summary: 'One profile, without its credentials.' })
  @ApiEnvelope(AuthProfileDto)
  @ApiErrors(READ)
  get(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthProfileDto> {
    return this.profiles.get(user, { projectId, targetId }, id);
  }

  @Patch(':id')
  @Manage()
  @ApiOperation({
    summary: 'Change the given fields.',
    description:
      'configuration and verification are replaced whole, and need a new test. Another login address or hint forgets the script of the AI.',
  })
  @ApiBody({ type: UpdateAuthProfileDto })
  @ApiEnvelope(AuthProfileDto)
  @ApiErrors(WRITE)
  update(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Body() body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    return this.profiles.update(user, { projectId, targetId }, id, body);
  }

  @Put(':id/credentials')
  @Manage()
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Replace the credentials.',
    description: 'Encrypted, and never returned.',
  })
  @ApiBody({ type: AuthCredentialsDto })
  @ApiEnvelope(AuthProfileDto)
  @ApiErrors({
    ...WRITE,
    403: 'FORBIDDEN, PROJECT_ACCESS_DENIED, SESSION_NOT_FRESH',
  })
  replaceCredentials(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Body() body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    const place = { projectId, targetId };
    return this.profiles.replaceCredentials(user, place, id, body);
  }

  @Post(':id/duplicate')
  @Manage()
  @ApiOperation({
    summary: 'Copy the settings, without the credentials or the script.',
  })
  @ApiBody({ type: DuplicateAuthProfileDto })
  @ApiEnvelope(AuthProfileDto, { status: 201 })
  @ApiErrors(WRITE)
  duplicate(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Body() body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    return this.profiles.duplicate(user, { projectId, targetId }, id, body);
  }

  @Post(':id/enable')
  @Manage()
  @Action('Use a disabled profile again.')
  enable(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthProfileDto> {
    const place = { projectId, targetId };
    return this.post(user, place, id, 'enable', 'AUTH_PROFILE_ENABLED');
  }

  @Post(':id/disable')
  @Manage()
  @Action('Keep the profile without using it. Stops its test.')
  disable(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthProfileDto> {
    const place = { projectId, targetId };
    return this.post(user, place, id, 'disable', 'AUTH_PROFILE_DISABLED');
  }

  @Post(':id/archive')
  @Manage()
  @Action('Put the profile away, read-only. Stops its test.')
  archive(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthProfileDto> {
    const place = { projectId, targetId };
    return this.post(user, place, id, 'archive', 'AUTH_PROFILE_ARCHIVED');
  }

  @Post(':id/unarchive')
  @Manage()
  @Action('Take the profile out of the archive.')
  unarchive(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthProfileDto> {
    const place = { projectId, targetId };
    return this.post(user, place, id, 'unarchive', 'AUTH_PROFILE_UNARCHIVED');
  }

  @Delete(':id')
  @RequirePermissions({ authProfile: ['delete'] })
  @Action('Delete a profile. Can be restored. Stops its test. ADMIN only.')
  remove(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthProfileDto> {
    return this.profiles.act(
      user,
      { projectId, targetId },
      id,
      AuditAction.AUTH_PROFILE_DELETED,
      { method: 'DELETE', path: '' },
    );
  }

  @Post(':id/restore')
  @RequirePermissions({ authProfile: ['delete'] })
  @Action('Restore a deleted profile. ADMIN only.')
  restore(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthProfileDto> {
    const place = { projectId, targetId };
    return this.post(user, place, id, 'restore', 'AUTH_PROFILE_RESTORED');
  }

  @Get(':id/script')
  @Read()
  @ApiOperation({ summary: 'The script written by the AI, to review it.' })
  @ApiEnvelope(AuthScriptDto)
  @ApiErrors(READ)
  script(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthScriptDto> {
    return this.profiles.script(user, { projectId, targetId }, id);
  }

  @Post(':id/script/approve')
  @HttpCode(HttpStatus.OK)
  @Manage()
  @ApiOperation({
    summary: 'Replay the script that was read from now on, without AI.',
    description: 'CONFLICT when it is no longer that one.',
  })
  @ApiBody({ type: ApproveAuthScriptDto })
  @ApiEnvelope(AuthProfileDto)
  @ApiErrors(WRITE)
  approveScript(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Body() body: ForwardedBody,
  ): Promise<AuthProfileDto> {
    return this.profiles.act(
      user,
      { projectId, targetId },
      id,
      AuditAction.AUTH_SCRIPT_APPROVED,
      { method: 'POST', path: '/script/approve', body },
    );
  }

  @Delete(':id/script')
  @Manage()
  @Action('Forget the script. The next test asks the AI again.')
  removeScript(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthProfileDto> {
    return this.profiles.act(
      user,
      { projectId, targetId },
      id,
      AuditAction.AUTH_SCRIPT_REMOVED,
      { method: 'DELETE', path: '/script' },
    );
  }

  @Post(':id/tests')
  @HttpCode(HttpStatus.ACCEPTED)
  @Manage()
  @ApiOperation({
    summary: 'Sign in once with ZAP, to check the profile.',
    description:
      'Answers at once: follow the test. Needs an approved scope, an open testing period and a connected ZAP instance. Five per profile in 15 minutes.',
  })
  @ApiEnvelope(AuthTestDto, { status: 202 })
  @ApiErrors({
    ...WRITE,
    409: `TARGET_SCOPE_NOT_APPROVED, ENGAGEMENT_NOT_OPEN, ${CLOSED}`,
  })
  startTest(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<AuthTestDto> {
    return this.profiles.startTest(user, { projectId, targetId }, id);
  }

  @Get(':id/tests')
  @Read()
  @ApiOperation({ summary: 'History of the tests, newest first.' })
  @ApiEnvelope(AuthTestDto, { list: true })
  @ApiErrors({ ...READ, 400: 'VALIDATION_ERROR' })
  tests(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<AuthTestDto>> {
    return this.profiles.tests(user, { projectId, targetId }, id, query);
  }

  @Get(':id/tests/:testId')
  @Read()
  @ApiOperation({ summary: 'Progress and result of a test.' })
  @ApiEnvelope(AuthTestDto)
  @ApiErrors(READ)
  test(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Param('testId', ParseUUIDPipe) testId: string,
  ): Promise<AuthTestDto> {
    return this.profiles.test(user, { projectId, targetId }, id, testId);
  }

  @Post(':id/tests/:testId/cancel')
  @HttpCode(HttpStatus.OK)
  @Manage()
  @ApiOperation({
    summary: 'Stop a test.',
    description:
      'At once while it waits, otherwise between two steps: a sign-in that has started ends first.',
  })
  @ApiEnvelope(AuthTestDto)
  @ApiErrors(WRITE)
  cancelTest(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Param('testId', ParseUUIDPipe) testId: string,
  ): Promise<AuthTestDto> {
    return this.profiles.act(
      user,
      { projectId, targetId },
      id,
      AuditAction.AUTH_TEST_CANCELLED,
      { method: 'POST', path: `/tests/${testId}/cancel` },
    );
  }

  private post(
    user: Principal,
    place: Place,
    id: string,
    path: string,
    action: AuditAction,
  ): Promise<AuthProfileDto> {
    return this.profiles.act(user, place, id, action, {
      method: 'POST',
      path: `/${path}`,
    });
  }
}
