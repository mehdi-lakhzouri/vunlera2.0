import { randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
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
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import {
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import { AiSettingsService } from './ai-settings.service';
import type { ForwardedBody } from './audited-calls.service';
import { AiProfileName } from './dto/ai-settings.enums';
import {
  CreateAiModelDto,
  CreateAiProviderDto,
  CreateOllamaDto,
  OllamaAddressDto,
  PutAiProfileDto,
  TestAiProviderDto,
  UpdateAiModelDto,
  UpdateAiPolicyDto,
  UpdateAiProviderDto,
} from './dto/ai-settings.requests';
import {
  AiModelDto,
  AiPolicyDto,
  AiProfileDto,
  AiProviderDto,
  AiProviderTestDto,
  AiUsageDto,
  OllamaConnectionDto,
  OllamaDiscoveryDto,
} from './dto/ai-settings.responses';

const UNAVAILABLE = { 503: 'AI_SERVICE_UNAVAILABLE' };
const INVALID = { 400: 'VALIDATION_ERROR', ...UNAVAILABLE };
const CHANGE = { ...INVALID, 404: 'NOT_FOUND', 409: 'CONFLICT' };
const FRESH = { 403: 'FORBIDDEN, SESSION_NOT_FRESH' };

/** What decides where our data goes, and with which key, needs a recent sign-in. */
@ApiTags('AI settings')
@ApiCookieAuth()
@Controller({ path: 'ai', version: '1' })
@RequirePermissions({ aiSettings: ['manage'] })
export class AiSettingsController {
  constructor(private readonly settings: AiSettingsService) {}

  @Post('ollama/discover')
  @RequireFreshSession()
  @HttpCode(200)
  @ApiOperation({
    summary: 'Check local Ollama and list its installed models.',
  })
  @ApiBody({ type: OllamaAddressDto })
  @ApiEnvelope(OllamaDiscoveryDto)
  @ApiErrors({ ...INVALID, ...FRESH, 409: 'CONFLICT' })
  discoverOllama(@Body() body: ForwardedBody): Promise<OllamaDiscoveryDto> {
    return this.settings.discoverOllama(body);
  }

  @Post('ollama')
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Register Ollama and its first chat model together.',
  })
  @ApiBody({ type: CreateOllamaDto })
  @ApiEnvelope(OllamaConnectionDto, { status: 201 })
  @ApiErrors({ ...INVALID, ...FRESH, 409: 'CONFLICT' })
  createOllama(@Body() body: ForwardedBody): Promise<OllamaConnectionDto> {
    const id = randomUUID();
    return this.settings.change(
      'POST',
      '/ollama',
      { ...body, id, modelId: randomUUID() },
      {
        action: 'AI_PROVIDER_CREATED',
        resourceType: 'ai_provider',
        resourceId: id,
      },
    );
  }

  @Get('providers')
  @ApiOperation({ summary: 'Every LLM provider, without its API key.' })
  @ApiEnvelope(AiProviderDto, { list: true })
  @ApiErrors(UNAVAILABLE)
  listProviders(): Promise<AiProviderDto[]> {
    return this.settings.read('/providers');
  }

  @Post('providers')
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Register a provider.',
    description:
      'providerType: OPENAI, ANTHROPIC, GEMINI or XAI. The API key is encrypted and never returned.',
  })
  @ApiBody({ type: CreateAiProviderDto })
  @ApiEnvelope(AiProviderDto, { status: 201 })
  @ApiErrors({ ...INVALID, ...FRESH, 409: 'CONFLICT' })
  createProvider(@Body() body: ForwardedBody): Promise<AiProviderDto> {
    const id = randomUUID();
    return this.settings.change(
      'POST',
      '/providers',
      { ...body, id },
      {
        action: 'AI_PROVIDER_CREATED',
        resourceType: 'ai_provider',
        resourceId: id,
      },
    );
  }

  @Patch('providers/:id')
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Rename, enable, disable, or replace the API key.',
    description:
      'A new baseUrl needs the API key again, except for local Ollama.',
  })
  @ApiBody({ type: UpdateAiProviderDto })
  @ApiEnvelope(AiProviderDto)
  @ApiErrors({ ...CHANGE, ...FRESH })
  updateProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ForwardedBody,
  ): Promise<AiProviderDto> {
    return this.settings.change('PATCH', `/providers/${id}`, body, {
      action: 'AI_PROVIDER_UPDATED',
      resourceType: 'ai_provider',
      resourceId: id,
    });
  }

  @Post('providers/:id/test')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Send a tiny real request to one of its models.',
    description: 'Takes up to 15 seconds and counts in the budget.',
  })
  @ApiBody({ type: TestAiProviderDto })
  @ApiEnvelope(AiProviderTestDto)
  @ApiErrors(CHANGE)
  testProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ForwardedBody,
  ): Promise<AiProviderTestDto> {
    return this.settings.testProvider(id, body);
  }

  @Get('models')
  @ApiOperation({ summary: 'Every registered model.' })
  @ApiEnvelope(AiModelDto, { list: true })
  @ApiErrors(UNAVAILABLE)
  listModels(): Promise<AiModelDto[]> {
    return this.settings.read('/models');
  }

  @Post('models')
  @ApiOperation({
    summary: 'Register a model of a provider.',
    description:
      'Limits, prices and capabilities left out are filled in when the model is well known.',
  })
  @ApiBody({ type: CreateAiModelDto })
  @ApiEnvelope(AiModelDto, { status: 201 })
  @ApiErrors(CHANGE)
  createModel(@Body() body: ForwardedBody): Promise<AiModelDto> {
    const id = randomUUID();
    return this.settings.change(
      'POST',
      '/models',
      { ...body, id },
      { action: 'AI_MODEL_CREATED', resourceType: 'ai_model', resourceId: id },
    );
  }

  @Patch('models/:id')
  @ApiOperation({ summary: 'Change its specifications, enable or disable it.' })
  @ApiBody({ type: UpdateAiModelDto })
  @ApiEnvelope(AiModelDto)
  @ApiErrors(CHANGE)
  updateModel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: ForwardedBody,
  ): Promise<AiModelDto> {
    return this.settings.change('PATCH', `/models/${id}`, body, {
      action: 'AI_MODEL_UPDATED',
      resourceType: 'ai_model',
      resourceId: id,
    });
  }

  @Delete('models/:id')
  @ApiOperation({
    summary: 'Delete a model.',
    description:
      'CONFLICT: a profile uses it. What it consumed stays in the usage.',
  })
  @ApiEnvelope(AiModelDto)
  @ApiErrors(CHANGE)
  deleteModel(@Param('id', ParseUUIDPipe) id: string): Promise<AiModelDto> {
    return this.settings.change('DELETE', `/models/${id}`, undefined, {
      action: 'AI_MODEL_DELETED',
      resourceType: 'ai_model',
      resourceId: id,
    });
  }

  @Get('profiles')
  @ApiOperation({ summary: 'The profiles configured so far.' })
  @ApiEnvelope(AiProfileDto, { list: true })
  @ApiErrors(UNAVAILABLE)
  listProfiles(): Promise<AiProfileDto[]> {
    return this.settings.read('/profiles');
  }

  @Put('profiles/:name')
  @ApiOperation({
    summary: 'Choose the models and settings of a profile.',
    description:
      'Send the version that was read, or 0 for a new profile. CONFLICT: someone changed it since.',
  })
  @ApiParam({ name: 'name', enum: AiProfileName, enumName: 'AiProfileName' })
  @ApiBody({ type: PutAiProfileDto })
  @ApiEnvelope(AiProfileDto)
  @ApiErrors(CHANGE)
  updateProfile(
    @Param('name', new ParseEnumPipe(AiProfileName)) name: AiProfileName,
    @Body() body: ForwardedBody,
  ): Promise<AiProfileDto> {
    return this.settings.change('PUT', `/profiles/${name}`, body, {
      action: 'AI_PROFILE_UPDATED',
      resourceType: 'ai_profile',
      resourceId: name,
    });
  }

  @Get('policy')
  @ApiOperation({ summary: 'Budgets and limits of every LLM call.' })
  @ApiEnvelope(AiPolicyDto)
  @ApiErrors(UNAVAILABLE)
  getPolicy(): Promise<AiPolicyDto> {
    return this.settings.read('/policy');
  }

  @Patch('policy')
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Change the limits, or stop every LLM call.',
    description: 'enabled: false stops every call.',
  })
  @ApiBody({ type: UpdateAiPolicyDto })
  @ApiEnvelope(AiPolicyDto)
  @ApiErrors({ ...INVALID, ...FRESH })
  updatePolicy(@Body() body: ForwardedBody): Promise<AiPolicyDto> {
    return this.settings.change('PATCH', '/policy', body, {
      action: 'AI_POLICY_UPDATED',
      resourceType: 'ai_policy',
      resourceId: 'global',
    });
  }

  @Get('usage')
  @ApiOperation({ summary: 'Tokens, estimated cost, latency and errors.' })
  @ApiQuery({ name: 'days', required: false, example: 30 })
  @ApiEnvelope(AiUsageDto)
  @ApiErrors(INVALID)
  getUsage(@Query('days') days: string | string[] = '30'): Promise<AiUsageDto> {
    return this.settings.read(
      `/usage?days=${encodeURIComponent(String(days))}`,
    );
  }
}
