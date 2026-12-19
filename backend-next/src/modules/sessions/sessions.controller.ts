import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import {
  ApiEmptyEnvelope,
  ApiEnvelope,
  ApiErrors,
} from '../../common/http/api-docs';
import {
  AnyRole,
  CurrentUser,
  RequirePermissions,
} from '../../core/auth/decorators';
import { RevokedSessionsDto, SessionDto } from './dto/session.responses';
import { SessionsService } from './sessions.service';

@ApiTags('Sessions')
@ApiCookieAuth()
@Controller({ path: 'sessions', version: '1' })
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  @AnyRole()
  @ApiOperation({ summary: 'Own open sessions, the latest used first.' })
  @ApiEnvelope(SessionDto, { list: true })
  list(@CurrentUser() user: Principal): Promise<SessionDto[]> {
    return this.sessions.list(user, user.userId);
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @AnyRole()
  @ApiOperation({ summary: 'End every other session of one’s own.' })
  @ApiEnvelope(RevokedSessionsDto)
  async revokeOthers(
    @CurrentUser() user: Principal,
  ): Promise<RevokedSessionsDto> {
    return { revoked: await this.sessions.revokeOthers(user) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @AnyRole()
  @ApiOperation({ summary: 'End one of one’s own sessions.' })
  @ApiEmptyEnvelope()
  @ApiErrors({ 404: 'SESSION_NOT_FOUND (also for a session of others)' })
  async revoke(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.sessions.revoke(user.userId, id);
  }
}

@ApiTags('Users')
@ApiCookieAuth()
@Controller({ path: 'users/:userId/sessions', version: '1' })
export class UserSessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get()
  @RequirePermissions({ session: ['list'] })
  @ApiOperation({ summary: 'Open sessions of a user.' })
  @ApiEnvelope(SessionDto, { list: true })
  @ApiErrors({ 404: 'USER_NOT_FOUND' })
  list(
    @CurrentUser() actor: Principal,
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<SessionDto[]> {
    return this.sessions.list(actor, userId);
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ session: ['revoke'] })
  @ApiOperation({ summary: 'End every session of a user.' })
  @ApiEnvelope(RevokedSessionsDto)
  async revokeAll(
    @Param('userId', ParseUUIDPipe) userId: string,
  ): Promise<RevokedSessionsDto> {
    return { revoked: await this.sessions.revokeAll(userId) };
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ session: ['revoke'] })
  @ApiOperation({ summary: 'End one session of a user.' })
  @ApiEmptyEnvelope()
  @ApiErrors({ 404: 'SESSION_NOT_FOUND' })
  async revoke(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.sessions.revoke(userId, id);
  }
}
