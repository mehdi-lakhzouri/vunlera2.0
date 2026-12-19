import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { seconds, Throttle } from '@nestjs/throttler';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import {
  CurrentUser,
  Public,
  RequirePermissions,
} from '../../core/auth/decorators';
import {
  AcceptInvitationDto,
  BulkCreateInvitationsDto,
  CreateInvitationDto,
  InvitationTokenDto,
  ListInvitationsQueryDto,
  RevokeInvitationDto,
} from './dto/invitation.requests';
import {
  AcceptedInvitationDto,
  BulkInvitationsDto,
  InvitationDto,
  InvitationPreviewDto,
} from './dto/invitation.responses';
import { InvitationAcceptanceService } from './invitation-acceptance.service';
import { InvitationsService } from './invitations.service';

const PUBLIC_LIMIT = { default: { limit: 10, ttl: seconds(60) } };

const TOKEN_ERRORS = {
  400: 'VALIDATION_ERROR',
  404: 'INVITATION_NOT_FOUND',
  409: 'INVITATION_ALREADY_ACCEPTED, USER_ALREADY_EXISTS',
  410: 'INVITATION_EXPIRED, INVITATION_REVOKED, INVITATION_NO_LONGER_VALID',
  429: 'RATE_LIMIT_EXCEEDED',
};

@ApiTags('Invitations')
@Controller({ path: 'invitations', version: '1' })
export class InvitationsController {
  constructor(
    private readonly invitations: InvitationsService,
    private readonly acceptance: InvitationAcceptanceService,
  ) {}

  // ── Invitee: the token is the credential ──────────────────────────────────

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({
    summary: 'Details of an invitation, for the activation page.',
    description: 'A POST, so that the token never appears in a URL or a log.',
  })
  @ApiEnvelope(InvitationPreviewDto)
  @ApiErrors(TOKEN_ERRORS)
  preview(
    @Body() { token }: InvitationTokenDto,
  ): Promise<InvitationPreviewDto> {
    return this.acceptance.preview(token);
  }

  @Post('accept')
  @Public()
  @Throttle(PUBLIC_LIMIT)
  @ApiOperation({
    summary: 'Activate the account and choose its password.',
    description:
      'Uses up the token, verifies the e-mail address and joins the project, all or nothing. Opens no session: sign in next.',
  })
  @ApiEnvelope(AcceptedInvitationDto, { status: 201 })
  @ApiErrors(TOKEN_ERRORS)
  accept(@Body() dto: AcceptInvitationDto): Promise<AcceptedInvitationDto> {
    return this.acceptance.accept(dto);
  }

  // ── ADMIN ─────────────────────────────────────────────────────────────────

  @Get()
  @ApiCookieAuth()
  @RequirePermissions({ invitation: ['read'] })
  @ApiOperation({ summary: 'List invitations, newest first.' })
  @ApiEnvelope(InvitationDto, { list: true })
  @ApiErrors({ 401: 'UNAUTHORIZED', 403: 'FORBIDDEN' })
  list(
    @Query() query: ListInvitationsQueryDto,
  ): Promise<Paginated<InvitationDto>> {
    return this.invitations.list(query);
  }

  @Get(':id')
  @ApiCookieAuth()
  @RequirePermissions({ invitation: ['read'] })
  @ApiOperation({ summary: 'One invitation.' })
  @ApiEnvelope(InvitationDto)
  @ApiErrors({ 403: 'FORBIDDEN', 404: 'INVITATION_NOT_FOUND' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<InvitationDto> {
    return this.invitations.get(id);
  }

  @Post()
  @ApiCookieAuth()
  @RequirePermissions({ invitation: ['create'] })
  @ApiOperation({
    summary: 'Invite someone.',
    description:
      'The link is sent by e-mail only and never returned here. It leaves after the response: lastSentAt becomes null if sending fails.',
  })
  @ApiEnvelope(InvitationDto, { status: 201 })
  @ApiErrors({
    400: 'VALIDATION_ERROR, PROJECT_ROLE_EXCEEDS_GLOBAL_ROLE',
    403: 'FORBIDDEN',
    404: 'PROJECT_NOT_FOUND',
    409: 'INVITATION_ALREADY_PENDING, USER_ALREADY_EXISTS',
  })
  create(
    @CurrentUser() actor: Principal,
    @Body() dto: CreateInvitationDto,
  ): Promise<InvitationDto> {
    return this.invitations.create(actor, dto);
  }

  @Post('bulk')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth()
  @RequirePermissions({ invitation: ['create'] })
  @ApiOperation({
    summary: 'Invite up to 50 people.',
    description:
      'A malformed entry rejects the whole request. Otherwise entries are independent: check each result.',
  })
  @ApiEnvelope(BulkInvitationsDto)
  @ApiErrors({ 400: 'VALIDATION_ERROR', 403: 'FORBIDDEN' })
  createMany(
    @CurrentUser() actor: Principal,
    @Body() { invitations }: BulkCreateInvitationsDto,
  ): Promise<BulkInvitationsDto> {
    return this.invitations.createMany(actor, invitations);
  }

  @Post(':id/resend')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth()
  @RequirePermissions({ invitation: ['create'] })
  @ApiOperation({ summary: 'Send a new link. The previous one stops working.' })
  @ApiEnvelope(InvitationDto)
  @ApiErrors({
    403: 'FORBIDDEN',
    404: 'INVITATION_NOT_FOUND, PROJECT_NOT_FOUND',
    409: 'INVITATION_ALREADY_ACCEPTED, INVITATION_ALREADY_PENDING, USER_ALREADY_EXISTS',
    410: 'INVITATION_REVOKED',
    429: 'INVITATION_RESENT_TOO_SOON',
  })
  resend(
    @CurrentUser() actor: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<InvitationDto> {
    return this.invitations.resend(actor, id);
  }

  @Post(':id/revoke')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth()
  @RequirePermissions({ invitation: ['revoke'] })
  @ApiOperation({ summary: 'Cancel an invitation that was not accepted.' })
  @ApiEnvelope(InvitationDto)
  @ApiErrors({
    403: 'FORBIDDEN',
    404: 'INVITATION_NOT_FOUND',
    409: 'INVITATION_ALREADY_ACCEPTED',
    410: 'INVITATION_REVOKED',
  })
  revoke(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() { reason }: RevokeInvitationDto,
  ): Promise<InvitationDto> {
    return this.invitations.revoke(id, reason);
  }
}
