import { randomUUID } from 'node:crypto';
import {
  Body,
  Controller,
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
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { ApiErrors } from '../../common/http/api-docs';
import {
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import { AiReply, AiRequest, EXAMPLES } from './ai-settings.docs';
import { type AiBody, AiSettingsService } from './ai-settings.service';

const AiProfileName = {
  FAST: 'FAST',
  REASONING: 'REASONING',
  REPORTING: 'REPORTING',
  EMBEDDING: 'EMBEDDING',
} as const;
type AiProfileName = keyof typeof AiProfileName;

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

  @Get('providers')
  @ApiOperation({ summary: 'Every LLM provider, without its API key.' })
  @AiReply([EXAMPLES.provider])
  @ApiErrors(UNAVAILABLE)
  listProviders(): Promise<object> {
    return this.settings.read('/providers');
  }

  @Post('providers')
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Register a provider.',
    description:
      'providerType: OPENAI, ANTHROPIC, GEMINI or XAI. The API key is encrypted and never returned.',
  })
  @AiRequest(EXAMPLES.newProvider)
  @AiReply(EXAMPLES.provider, 201)
  @ApiErrors({ ...INVALID, ...FRESH, 409: 'CONFLICT' })
  createProvider(@Body() body: AiBody): Promise<object> {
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
    description: 'A new baseUrl needs the API key again.',
  })
  @AiRequest(EXAMPLES.providerChange)
  @AiReply(EXAMPLES.provider)
  @ApiErrors({ ...CHANGE, ...FRESH })
  updateProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AiBody,
  ): Promise<object> {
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
  @AiRequest(EXAMPLES.providerTest)
  @AiReply(EXAMPLES.providerTestResult)
  @ApiErrors(CHANGE)
  testProvider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AiBody,
  ): Promise<object> {
    return this.settings.testProvider(id, body);
  }

  @Get('models')
  @ApiOperation({ summary: 'Every registered model.' })
  @AiReply([EXAMPLES.model])
  @ApiErrors(UNAVAILABLE)
  listModels(): Promise<object> {
    return this.settings.read('/models');
  }

  @Post('models')
  @ApiOperation({
    summary: 'Register a model of a provider.',
    description:
      'Limits, prices and capabilities left out are filled in when the model is well known.',
  })
  @AiRequest(EXAMPLES.newModel)
  @AiReply(EXAMPLES.model, 201)
  @ApiErrors(CHANGE)
  createModel(@Body() body: AiBody): Promise<object> {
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
  @AiRequest(EXAMPLES.modelChange)
  @AiReply(EXAMPLES.model)
  @ApiErrors(CHANGE)
  updateModel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AiBody,
  ): Promise<object> {
    return this.settings.change('PATCH', `/models/${id}`, body, {
      action: 'AI_MODEL_UPDATED',
      resourceType: 'ai_model',
      resourceId: id,
    });
  }

  @Get('profiles')
  @ApiOperation({ summary: 'The profiles configured so far.' })
  @AiReply([EXAMPLES.profile])
  @ApiErrors(UNAVAILABLE)
  listProfiles(): Promise<object> {
    return this.settings.read('/profiles');
  }

  @Put('profiles/:name')
  @ApiOperation({
    summary: 'Choose the models and settings of a profile.',
    description:
      'Send the version that was read, or 0 for a new profile. CONFLICT: someone changed it since.',
  })
  @ApiParam({ name: 'name', enum: AiProfileName, enumName: 'AiProfileName' })
  @AiRequest(EXAMPLES.profileChange)
  @AiReply(EXAMPLES.profile)
  @ApiErrors(CHANGE)
  updateProfile(
    @Param('name', new ParseEnumPipe(AiProfileName)) name: AiProfileName,
    @Body() body: AiBody,
  ): Promise<object> {
    return this.settings.change('PUT', `/profiles/${name}`, body, {
      action: 'AI_PROFILE_UPDATED',
      resourceType: 'ai_profile',
      resourceId: name,
    });
  }

  @Get('policy')
  @ApiOperation({ summary: 'Budgets and limits of every LLM call.' })
  @AiReply(EXAMPLES.policy)
  @ApiErrors(UNAVAILABLE)
  getPolicy(): Promise<object> {
    return this.settings.read('/policy');
  }

  @Patch('policy')
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Change the limits, or stop every LLM call.',
    description: 'enabled: false stops every call.',
  })
  @AiRequest(EXAMPLES.policyChange)
  @AiReply(EXAMPLES.policy)
  @ApiErrors({ ...INVALID, ...FRESH })
  updatePolicy(@Body() body: AiBody): Promise<object> {
    return this.settings.change('PATCH', '/policy', body, {
      action: 'AI_POLICY_UPDATED',
      resourceType: 'ai_policy',
      resourceId: 'global',
    });
  }

  @Get('usage')
  @ApiOperation({ summary: 'Tokens, estimated cost, latency and errors.' })
  @ApiQuery({ name: 'days', required: false, example: 30 })
  @AiReply(EXAMPLES.usage)
  @ApiErrors(INVALID)
  getUsage(@Query('days') days: string | string[] = '30'): Promise<object> {
    return this.settings.read(
      `/usage?days=${encodeURIComponent(String(days))}`,
    );
  }
}
