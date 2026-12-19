import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { seconds, Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import type { Principal } from '../../common/context/request-context';
import {
  ApiEmptyEnvelope,
  ApiEnvelope,
  ApiErrors,
} from '../../common/http/api-docs';
import {
  AllowPendingMfa,
  AnyRole,
  CurrentUser,
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import { AccountSecurityService } from './account-security.service';
import {
  AccountSecurityDto,
  ReauthenticatedDto,
  ReauthenticateDto,
} from './dto/account-security.dto';

/**
 * What Better Auth's two-factor and passkey routes under /api/v1/auth leave
 * out. Enrolment, recovery codes and passkeys themselves are there.
 */
@ApiTags('Account security')
@ApiCookieAuth()
@Controller({ version: '1' })
export class AccountSecurityController {
  constructor(private readonly security: AccountSecurityService) {}

  @Get('users/me/security')
  @AnyRole()
  @ApiOperation({ summary: 'Own second factors and remaining recovery codes.' })
  @ApiEnvelope(AccountSecurityDto)
  overview(@CurrentUser() user: Principal): Promise<AccountSecurityDto> {
    return this.security.overview(user);
  }

  @Post('sessions/current/reauthenticate')
  @HttpCode(HttpStatus.OK)
  @AnyRole()
  @AllowPendingMfa()
  @Throttle({ default: { limit: 10, ttl: seconds(60) } })
  @ApiOperation({
    summary: 'Confirm one’s identity, after SESSION_NOT_FRESH.',
    description:
      'Takes the password, and the code of the authenticator app if there is one. With passkeys only, sign in with the passkey instead.',
  })
  @ApiEnvelope(ReauthenticatedDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR, MFA_CODE_REQUIRED',
    403: 'REAUTHENTICATION_FAILED',
    409: 'PASSKEY_REQUIRED',
    429: 'ACCOUNT_TEMPORARILY_LOCKED, RATE_LIMIT_EXCEEDED',
  })
  async reauthenticate(
    @Req() req: Request,
    @CurrentUser() user: Principal,
    @Body() dto: ReauthenticateDto,
  ): Promise<ReauthenticatedDto> {
    return { freshUntil: await this.security.reauthenticate(req, user, dto) };
  }

  @Post('users/:id/mfa/reset')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ user: ['set-password'] })
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Remove every second factor of a user who lost them.',
    description: 'Also ends their sessions and forgets their trusted devices.',
  })
  @ApiEmptyEnvelope()
  @ApiErrors({
    403: 'FORBIDDEN, SESSION_NOT_FRESH',
    404: 'USER_NOT_FOUND',
    409: 'CANNOT_MODIFY_SELF',
  })
  async resetMfa(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.security.resetMfa(actor, id);
  }
}
