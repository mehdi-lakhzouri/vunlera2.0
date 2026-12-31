import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { RequirePermissions } from '../../core/auth/decorators';
import { ListAgentActivityQueryDto } from './dto/activity.query';
import {
  AgentActivityDetailDto,
  AgentActivityDto,
  AgentTracingDto,
} from './dto/activity.responses';

const ACTIVITY = '/agent-activity';
const ERRORS = { 403: 'FORBIDDEN', 503: 'AI_SERVICE_UNAVAILABLE' };

/** ADMIN only: it covers the runs of every project. It changes nothing, so nothing is audited. */
@ApiTags('Agent activity')
@ApiCookieAuth()
@Controller({ path: 'agent-activity', version: '1' })
@RequirePermissions({ aiSettings: ['manage'] })
export class AgentActivityController {
  constructor(private readonly ai: AiServiceClient) {}

  @Get()
  @ApiOperation({
    summary: 'The agent runs, the most recent first.',
    description: 'Never what a run read, wrote or asked.',
  })
  @ApiEnvelope(AgentActivityDto, { list: true })
  @ApiErrors({ 400: 'VALIDATION_ERROR', ...ERRORS })
  list(
    @Query() query: ListAgentActivityQueryDto,
  ): Promise<Paginated<AgentActivityDto>> {
    return this.ai.search(ACTIVITY, query);
  }

  // Before :id, which would take this name for an identifier.
  @Get('tracing')
  @ApiOperation({
    summary: 'How the runs are recorded, and whether copies leave.',
  })
  @ApiEnvelope(AgentTracingDto)
  @ApiErrors(ERRORS)
  tracing(): Promise<AgentTracingDto> {
    return this.ai.call('GET', `${ACTIVITY}/tracing`);
  }

  @Get(':id')
  @ApiOperation({ summary: 'What happened in one run, without its content.' })
  @ApiEnvelope(AgentActivityDetailDto)
  @ApiErrors({ 400: 'BAD_REQUEST', ...ERRORS, 404: 'NOT_FOUND' })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AgentActivityDetailDto> {
    return this.ai.call('GET', `${ACTIVITY}/${id}`);
  }
}
