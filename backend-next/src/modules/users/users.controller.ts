import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import {
  AllowPendingMfa,
  AnyRole,
  CurrentUser,
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import { UserLifecycleService } from './user-lifecycle.service';

/**
 * Only what Better Auth's Admin plugin does not provide. Listing, roles,
 * suspension and session revocation are under /api/v1/auth/admin/*. Accounts are
 * created by accepting an invitation.
 */
@ApiTags('Users')
@ApiCookieAuth()
@Controller({ path: 'users', version: '1' })
export class UsersController {
  constructor(private readonly lifecycle: UserLifecycleService) {}

  @Get('me')
  @AnyRole()
  @AllowPendingMfa()
  @ApiOperation({ summary: 'Current user and MFA status of the session.' })
  me(
    @CurrentUser() user: Principal,
  ): Pick<Principal, 'userId' | 'email' | 'name' | 'role' | 'mfaStatus'> {
    const { userId, email, name, role, mfaStatus } = user;
    return { userId, email, name, role, mfaStatus };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['delete'] })
  @ApiOperation({ summary: 'Soft-delete a user and end their sessions.' })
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
  async restore(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.lifecycle.restore(id);
  }

  @Delete(':id/permanent')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['delete'] })
  @RequireFreshSession()
  @ApiOperation({ summary: 'Permanently delete a soft-deleted user.' })
  async removePermanently(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.lifecycle.deletePermanently(id);
  }
}
