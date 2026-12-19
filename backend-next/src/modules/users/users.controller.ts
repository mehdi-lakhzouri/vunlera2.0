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
  AllowPendingMfa,
  AnyRole,
  CurrentUser,
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import {
  ChangeRoleDto,
  ListUsersQueryDto,
  SuspendUserDto,
  UpdateProfileDto,
} from './dto/user.requests';
import {
  CurrentUserDto,
  ProfileDto,
  UserDto,
  UserSummaryDto,
} from './dto/user.responses';
import { UserLifecycleService } from './user-lifecycle.service';
import { UsersService } from './users.service';

/**
 * One's own profile, and account management for ADMIN. Accounts are created by
 * accepting an invitation, and nobody sets someone else's password.
 */
@ApiTags('Users')
@ApiCookieAuth()
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly lifecycle: UserLifecycleService,
  ) {}

  @Get('me')
  @AnyRole()
  @AllowPendingMfa()
  @ApiOperation({ summary: 'Current user and MFA status of the session.' })
  @ApiEnvelope(CurrentUserDto)
  me(@CurrentUser() user: Principal): CurrentUserDto {
    const { userId, email, name, role, mfaStatus } = user;
    return { userId, email, name, role, mfaStatus };
  }

  @Get('me/profile')
  @AnyRole()
  @ApiOperation({ summary: 'Own profile.' })
  @ApiEnvelope(ProfileDto)
  ownProfile(@CurrentUser() user: Principal): Promise<ProfileDto> {
    return this.users.profile(user.userId);
  }

  @Patch('me/profile')
  @AnyRole()
  @ApiOperation({ summary: 'Change own name or phone number.' })
  @ApiEnvelope(ProfileDto)
  @ApiErrors({ 400: 'VALIDATION_ERROR' })
  async updateOwnProfile(
    @CurrentUser() user: Principal,
    @Body() dto: UpdateProfileDto,
  ): Promise<ProfileDto> {
    await this.users.updateProfile(user.userId, dto);
    return this.users.profile(user.userId);
  }

  @Get()
  @RequirePermissions({ user: ['list'] })
  @ApiOperation({ summary: 'Search, filter and sort accounts.' })
  @ApiEnvelope(UserSummaryDto, { list: true })
  list(@Query() query: ListUsersQueryDto): Promise<Paginated<UserSummaryDto>> {
    return this.users.list(query);
  }

  @Get(':id')
  @RequirePermissions({ user: ['get'] })
  @ApiOperation({ summary: 'One account, deleted ones included.' })
  @ApiEnvelope(UserDto)
  @ApiErrors({ 404: 'USER_NOT_FOUND' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<UserDto> {
    return this.users.get(id);
  }

  @Patch(':id')
  @RequirePermissions({ user: ['update'] })
  @ApiOperation({ summary: 'Change the name or phone number of a user.' })
  @ApiEnvelope(UserDto)
  @ApiErrors({ 400: 'VALIDATION_ERROR', 404: 'USER_NOT_FOUND' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserDto> {
    await this.users.updateProfile(id, dto);
    return this.users.get(id);
  }

  @Put(':id/role')
  @RequirePermissions({ user: ['set-role'] })
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Change the global role and end the sessions of the user.',
    description:
      'Becoming VIEWER also lowers PENTESTER memberships, and is refused while the user owns projects.',
  })
  @ApiEnvelope(UserDto)
  @ApiErrors({
    403: 'FORBIDDEN, SESSION_NOT_FRESH',
    404: 'USER_NOT_FOUND',
    409: 'CANNOT_MODIFY_SELF, USER_OWNS_PROJECTS, LAST_ADMIN_PROTECTED',
  })
  changeRole(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { role }: ChangeRoleDto,
  ): Promise<UserDto> {
    return this.users.changeRole(actor, id, role);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['ban'] })
  @ApiOperation({ summary: 'Block an account and end its sessions.' })
  @ApiEnvelope(UserDto)
  @ApiErrors({
    404: 'USER_NOT_FOUND',
    409: 'CANNOT_MODIFY_SELF, USER_ALREADY_SUSPENDED, LAST_ADMIN_PROTECTED',
  })
  suspend(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendUserDto,
  ): Promise<UserDto> {
    return this.users.suspend(actor, id, dto);
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['ban'] })
  @ApiOperation({ summary: 'Lift a suspension.' })
  @ApiEnvelope(UserDto)
  @ApiErrors({ 404: 'USER_NOT_FOUND', 409: 'USER_NOT_SUSPENDED' })
  reactivate(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<UserDto> {
    return this.users.reactivate(actor, id);
  }

  @Post(':id/password-reset')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['set-password'] })
  @ApiOperation({
    summary: 'E-mail a password reset link to the user.',
    description: 'The password itself is never seen or chosen by someone else.',
  })
  @ApiEmptyEnvelope()
  @ApiErrors({ 404: 'USER_NOT_FOUND', 409: 'USER_ALREADY_SUSPENDED' })
  async sendPasswordReset(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.users.sendPasswordReset(id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['delete'] })
  @ApiOperation({ summary: 'Soft-delete a user and end their sessions.' })
  @ApiEmptyEnvelope()
  @ApiErrors({
    404: 'USER_NOT_FOUND',
    409: 'CANNOT_DELETE_SELF, LAST_ADMIN_PROTECTED',
  })
  async remove(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.lifecycle.softDelete(actor.userId, id);
  }

  @Post(':id/restore')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['delete'] })
  @ApiOperation({ summary: 'Restore a soft-deleted user.' })
  @ApiEmptyEnvelope()
  @ApiErrors({ 404: 'USER_NOT_FOUND' })
  async restore(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.lifecycle.restore(id);
  }

  @Delete(':id/permanent')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['delete'] })
  @RequireFreshSession()
  @ApiOperation({ summary: 'Permanently delete a soft-deleted user.' })
  @ApiEmptyEnvelope()
  @ApiErrors({
    403: 'FORBIDDEN, SESSION_NOT_FRESH',
    404: 'USER_NOT_FOUND',
    409: 'NOT_SOFT_DELETED, RESOURCE_IN_USE',
  })
  async removePermanently(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.lifecycle.deletePermanently(id);
  }
}
