import { Body, Controller, Get, HttpCode, Post, Put } from '@nestjs/common';
import { ApiBody, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import {
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import type { ForwardedBody } from '../ai/audited-calls.service';
import { AuditAction } from '../audit/audit.constants';
import {
  InstallZapAddOnsDto,
  PutZapCallbacksDto,
  PutZapSettingsDto,
  ReplaceZapApiKeyDto,
} from './dto/zap.requests';
import {
  ZapAddOnsDto,
  ZapCallbacksDto,
  ZapCapabilitiesDto,
  ZapSettingsDto,
  ZapStatusDto,
  ZapSummaryDto,
  ZapVersionDto,
} from './dto/zap.responses';
import { ZapService } from './zap.service';

const ERRORS = { 403: 'FORBIDDEN', 503: 'AI_SERVICE_UNAVAILABLE' };
const NOT_CONFIGURED = { 404: 'NOT_FOUND: ZAP is not configured' };
const FRESH = { 403: 'FORBIDDEN, SESSION_NOT_FRESH' };

/** One ZAP for the platform. Everything here but the summary is for ADMIN. */
@ApiTags('OWASP ZAP')
@ApiCookieAuth()
@Controller({ path: 'zap', version: '1' })
export class ZapController {
  constructor(private readonly zap: ZapService) {}

  @Get('summary')
  @RequirePermissions({ zap: ['read'] })
  @ApiOperation({
    summary: 'Whether ZAP is available and what it can do, for every role.',
  })
  @ApiEnvelope(ZapSummaryDto)
  @ApiErrors(ERRORS)
  summary(): Promise<ZapSummaryDto> {
    return this.zap.summary();
  }

  @Get('settings')
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({ summary: 'The configured instance, without its API key.' })
  @ApiEnvelope(ZapSettingsDto)
  @ApiErrors(ERRORS)
  settings(): Promise<ZapSettingsDto> {
    return this.zap.read('/settings');
  }

  @Put('settings')
  @RequirePermissions({ zap: ['manage'] })
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Configure the instance, or change its settings.',
    description:
      'Only addresses approved in the environment of the service. A new address needs the API key again.',
  })
  @ApiBody({ type: PutZapSettingsDto })
  @ApiEnvelope(ZapSettingsDto)
  @ApiErrors({ 400: 'VALIDATION_ERROR', ...ERRORS, ...FRESH })
  putSettings(@Body() body: ForwardedBody): Promise<ZapSettingsDto> {
    return this.zap.change(
      AuditAction.ZAP_SETTINGS_UPDATED,
      'PUT',
      '/settings',
      body,
    );
  }

  @Put('settings/api-key')
  @RequirePermissions({ zap: ['manage'] })
  @RequireFreshSession()
  @ApiOperation({ summary: 'Replace the API key.' })
  @ApiBody({ type: ReplaceZapApiKeyDto })
  @ApiEnvelope(ZapSettingsDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    ...ERRORS,
    ...FRESH,
    ...NOT_CONFIGURED,
  })
  replaceApiKey(@Body() body: ForwardedBody): Promise<ZapSettingsDto> {
    return this.zap.change(
      AuditAction.ZAP_API_KEY_REPLACED,
      'PUT',
      '/settings/api-key',
      body,
    );
  }

  @Get('callbacks')
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({
    summary: 'The server that an attack may ask the application to call.',
  })
  @ApiEnvelope(ZapCallbacksDto)
  @ApiErrors({ ...ERRORS, ...NOT_CONFIGURED })
  callbacks(): Promise<ZapCallbacksDto> {
    return this.zap.read('/callbacks');
  }

  @Put('callbacks')
  @RequirePermissions({ zap: ['manage'] })
  @RequireFreshSession()
  @ApiOperation({
    summary:
      'Choose the server that an attack may ask the application to call.',
    description:
      'ZAP learns it at the next active scan. Whoever runs a public server sees the calls.',
  })
  @ApiBody({ type: PutZapCallbacksDto })
  @ApiEnvelope(ZapCallbacksDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    ...ERRORS,
    ...FRESH,
    ...NOT_CONFIGURED,
  })
  putCallbacks(@Body() body: ForwardedBody): Promise<ZapCallbacksDto> {
    return this.zap.change(
      AuditAction.ZAP_CALLBACKS_UPDATED,
      'PUT',
      '/callbacks',
      body,
    );
  }

  @Post('enable')
  @HttpCode(200)
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({ summary: 'Use the instance again.' })
  @ApiEnvelope(ZapSettingsDto)
  @ApiErrors({ ...ERRORS, ...NOT_CONFIGURED })
  enable(): Promise<ZapSettingsDto> {
    return this.zap.change(AuditAction.ZAP_ENABLED, 'POST', '/enable');
  }

  @Post('disable')
  @HttpCode(200)
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({ summary: 'Stop calling the instance. The settings stay.' })
  @ApiEnvelope(ZapSettingsDto)
  @ApiErrors({ ...ERRORS, ...NOT_CONFIGURED })
  disable(): Promise<ZapSettingsDto> {
    return this.zap.change(AuditAction.ZAP_DISABLED, 'POST', '/disable');
  }

  @Get('status')
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({ summary: 'Result of the last check. Does not call ZAP.' })
  @ApiEnvelope(ZapStatusDto)
  @ApiErrors(ERRORS)
  status(): Promise<ZapStatusDto> {
    return this.zap.read('/status');
  }

  @Post('check')
  @HttpCode(200)
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({
    summary: 'Test the connection now.',
    description:
      'Reads the version and the add-ons, and scans nothing. Takes up to 20 seconds. A failed check answers 200 with its status.',
  })
  @ApiEnvelope(ZapStatusDto)
  @ApiErrors(ERRORS)
  check(): Promise<ZapStatusDto> {
    return this.zap.check('/check');
  }

  @Get('version')
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({ summary: 'Version found by the last successful check.' })
  @ApiEnvelope(ZapVersionDto)
  @ApiErrors(ERRORS)
  version(): Promise<ZapVersionDto> {
    return this.zap.read('/version');
  }

  @Get('add-ons')
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({ summary: 'Installed add-ons, as last read.' })
  @ApiEnvelope(ZapAddOnsDto)
  @ApiErrors(ERRORS)
  addOns(): Promise<ZapAddOnsDto> {
    return this.zap.read('/add-ons');
  }

  @Post('add-ons/refresh')
  @HttpCode(200)
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({
    summary: 'Read the add-ons again. Also a connection check.',
    description: 'When it fails, the previous list stays and stale is true.',
  })
  @ApiEnvelope(ZapAddOnsDto)
  @ApiErrors(ERRORS)
  refreshAddOns(): Promise<ZapAddOnsDto> {
    return this.zap.check('/add-ons/refresh');
  }

  @Post('add-ons/install')
  @HttpCode(202)
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({
    summary: 'Install or update add-ons that Vunlera uses, in a worker.',
    description:
      'ZAP downloads them from its marketplace. The rules and the policies are then read again. Never during a scan.',
  })
  @ApiBody({ type: InstallZapAddOnsDto })
  @ApiEnvelope(ZapAddOnsDto, { status: 202 })
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    ...ERRORS,
    ...NOT_CONFIGURED,
    409: 'CONFLICT: ZAP is disabled, used by a scan or a test, or already installing',
  })
  installAddOns(@Body() body: ForwardedBody): Promise<ZapAddOnsDto> {
    return this.zap.change(
      AuditAction.ZAP_ADD_ONS_INSTALLED,
      'POST',
      '/add-ons/install',
      body,
    );
  }

  @Get('capabilities')
  @RequirePermissions({ zap: ['manage'] })
  @ApiOperation({ summary: 'What the installed add-ons allow.' })
  @ApiEnvelope(ZapCapabilitiesDto)
  @ApiErrors(ERRORS)
  capabilities(): Promise<ZapCapabilitiesDto> {
    return this.zap.read('/capabilities');
  }
}
