import {
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import { CurrentUser, RequirePermissions } from '../../core/auth/decorators';
import {
  ListZapPoliciesQueryDto,
  ListZapPolicyRulesQueryDto,
} from './dto/zap-policies.query';
import {
  ZapPoliciesSyncDto,
  ZapPolicyCompatibilityDto,
  ZapPolicyDto,
  ZapPolicyListItemDto,
  ZapPolicyRuleDto,
  ZapPolicyStatsDto,
} from './dto/zap-policies.responses';
import { ZapPoliciesService } from './zap-policies.service';

const ERRORS = { 403: 'FORBIDDEN', 503: 'AI_SERVICE_UNAVAILABLE' };
const ONE = { 400: 'BAD_REQUEST', ...ERRORS, 404: 'NOT_FOUND' };

/** Every role reads the catalog; ADMIN refreshes it. Nobody changes a policy. */
@ApiTags('OWASP ZAP policies')
@ApiCookieAuth()
@Controller({ path: 'zap/policies', version: '1' })
export class ZapPoliciesController {
  constructor(private readonly policies: ZapPoliciesService) {}

  @Get()
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({
    summary: 'Search the active scan policies of ZAP.',
    description: 'Sorted by name. A policy that ZAP lost stays, UNAVAILABLE.',
  })
  @ApiEnvelope(ZapPolicyListItemDto, { list: true })
  @ApiErrors({ 400: 'VALIDATION_ERROR', ...ERRORS })
  list(
    @Query() query: ListZapPoliciesQueryDto,
  ): Promise<Paginated<ZapPolicyListItemDto>> {
    return this.policies.list(query);
  }

  // Before :id, which would take these names for identifiers.
  @Get('stats')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({ summary: 'Counts by status and source.' })
  @ApiEnvelope(ZapPolicyStatsDto)
  @ApiErrors(ERRORS)
  stats(): Promise<ZapPolicyStatsDto> {
    return this.policies.stats();
  }

  @Get('sync-status')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({
    summary: 'Result of the last synchronization. Does not call ZAP.',
    description: 'Only ADMIN gets the reason of a failure.',
  })
  @ApiEnvelope(ZapPoliciesSyncDto)
  @ApiErrors(ERRORS)
  syncStatus(@CurrentUser() user: Principal): Promise<ZapPoliciesSyncDto> {
    return this.policies.syncStatus(user.role);
  }

  @Post('sync')
  @HttpCode(200)
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({
    summary: 'Read the active scan policies of ZAP again.',
    description:
      'Scans nothing and changes nothing in ZAP. Takes up to 25 seconds. A failure answers 200 with its status and leaves the catalog as it was. ADMIN only.',
  })
  @ApiEnvelope(ZapPoliciesSyncDto)
  @ApiErrors({
    ...ERRORS,
    404: 'NOT_FOUND: ZAP is not configured',
    409: 'CONFLICT: ZAP is disabled, its rules were never synchronized, its settings changed meanwhile, or a synchronization is running',
  })
  sync(): Promise<ZapPoliciesSyncDto> {
    return this.policies.sync();
  }

  @Get(':id')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({ summary: 'One policy.' })
  @ApiEnvelope(ZapPolicyDto)
  @ApiErrors(ONE)
  get(@Param('id', ParseUUIDPipe) id: string): Promise<ZapPolicyDto> {
    return this.policies.get(id);
  }

  @Get(':id/rules')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({
    summary: 'How the policy sets each active rule.',
    description:
      'Sorted by pluginId. The names and the alerts come from the catalog of rules.',
  })
  @ApiEnvelope(ZapPolicyRuleDto, { list: true })
  @ApiErrors({ ...ONE, 400: 'VALIDATION_ERROR' })
  rules(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListZapPolicyRulesQueryDto,
  ): Promise<Paginated<ZapPolicyRuleDto>> {
    return this.policies.rules(id, query);
  }

  @Get(':id/compatibility')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({
    summary: 'Whether the policy is current and its rules can run.',
    description:
      'Compares what is stored: the policy, the catalog of rules and the last checks of ZAP. Does not call ZAP.',
  })
  @ApiEnvelope(ZapPolicyCompatibilityDto)
  @ApiErrors(ONE)
  compatibility(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ZapPolicyCompatibilityDto> {
    return this.policies.compatibility(id);
  }
}
