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
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import { CurrentUser, RequirePermissions } from '../../core/auth/decorators';
import type { Principal } from '../../common/context/request-context';
import { ListZapRulesQueryDto } from './dto/zap-rules.query';
import {
  ZapRuleDto,
  ZapRuleListItemDto,
  ZapRulesSyncDto,
  ZapRuleStatsDto,
} from './dto/zap-rules.responses';
import { ZapRulesService } from './zap-rules.service';

const ERRORS = { 403: 'FORBIDDEN', 503: 'AI_SERVICE_UNAVAILABLE' };

/** Every role reads the catalog; ADMIN refreshes it. */
@ApiTags('OWASP ZAP rules')
@ApiCookieAuth()
@Controller({ path: 'zap/rules', version: '1' })
export class ZapRulesController {
  constructor(private readonly rules: ZapRulesService) {}

  @Get()
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({
    summary: 'Search the scan rules of ZAP.',
    description:
      'One entry per alert: a rule with several alerts has several entries with the same pluginId. Sorted by pluginId, then alertRef.',
  })
  @ApiEnvelope(ZapRuleListItemDto, { list: true })
  @ApiErrors({ 400: 'VALIDATION_ERROR', ...ERRORS })
  list(
    @Query() query: ListZapRulesQueryDto,
  ): Promise<Paginated<ZapRuleListItemDto>> {
    return this.rules.list(query);
  }

  // Before :id, which would take these names for identifiers.
  @Get('stats')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({ summary: 'Counts by type, risk and add-on.' })
  @ApiEnvelope(ZapRuleStatsDto)
  @ApiErrors(ERRORS)
  stats(): Promise<ZapRuleStatsDto> {
    return this.rules.stats();
  }

  @Get('sync-status')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({
    summary: 'Result of the last synchronization. Does not call ZAP.',
    description: 'Only ADMIN gets the reason of a failure.',
  })
  @ApiEnvelope(ZapRulesSyncDto)
  @ApiErrors(ERRORS)
  syncStatus(@CurrentUser() user: Principal): Promise<ZapRulesSyncDto> {
    return this.rules.syncStatus(user.role);
  }

  @Post('sync')
  @HttpCode(200)
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({
    summary: 'Read the rules of ZAP and their official documentation again.',
    description:
      'Scans nothing. Takes up to 25 seconds. A failure answers 200 with its status and leaves the catalog as it was. ADMIN only.',
  })
  @ApiEnvelope(ZapRulesSyncDto)
  @ApiErrors({
    ...ERRORS,
    404: 'NOT_FOUND: ZAP is not configured',
    409: 'CONFLICT: ZAP is disabled, its settings changed meanwhile, or a synchronization is running',
  })
  sync(): Promise<ZapRulesSyncDto> {
    return this.rules.sync();
  }

  @Get(':id')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({ summary: 'One rule, with its description and solution.' })
  @ApiEnvelope(ZapRuleDto)
  @ApiErrors({ 400: 'BAD_REQUEST', ...ERRORS, 404: 'NOT_FOUND' })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<ZapRuleDto> {
    return this.rules.get(id);
  }
}
