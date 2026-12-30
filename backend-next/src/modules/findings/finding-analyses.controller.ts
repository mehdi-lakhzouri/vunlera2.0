import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import { CurrentUser, RequirePermissions } from '../../core/auth/decorators';
import { ReviewAnalysisDto } from './dto/analysis.requests';
import { AnalysesDto, AnalysisDto } from './dto/analysis.responses';
import { FindingAnalysesService } from './finding-analyses.service';

const READ = {
  400: 'VALIDATION_ERROR',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  503: 'AI_SERVICE_UNAVAILABLE',
};
const WRITE = {
  ...READ,
  403: 'FORBIDDEN, PROJECT_ACCESS_DENIED',
  409: 'CONFLICT, TARGET_ARCHIVED, PROJECT_ARCHIVED',
};
const FindingId = () => Param('findingId', ParseUUIDPipe);
const Id = () => Param('id', ParseUUIDPipe);
const Read = () => RequirePermissions({ finding: ['read'] });
/** Then ADMIN, the owner and PENTESTER members: see ProjectAccessService. */
const Execute = () => RequirePermissions({ aiAgent: ['execute'] });
const Validate = () => RequirePermissions({ finding: ['validate'] });

@ApiTags('Findings')
@ApiCookieAuth()
@ApiParam({ name: 'findingId', format: 'uuid' })
@Controller({ path: 'findings/:findingId/analyses', version: '1' })
export class FindingAnalysesController {
  constructor(private readonly analyses: FindingAnalysesService) {}

  @Get()
  @Read()
  @ApiOperation({
    summary: 'The analyses of a finding, and whether another one can start.',
    description:
      'What the agent proposes is not a decision: only a review by a person is one.',
  })
  @ApiEnvelope(AnalysesDto)
  @ApiErrors(READ)
  list(
    @CurrentUser() user: Principal,
    @FindingId() findingId: string,
  ): Promise<AnalysesDto> {
    return this.analyses.list(user, findingId);
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @Execute()
  @ApiOperation({
    summary: 'Ask the Validation Agent to assess a finding.',
    description:
      'It reads what is already stored, and sends nothing to the application. One at a time for each finding.',
  })
  @ApiEnvelope(AnalysisDto, { status: 202 })
  @ApiErrors(WRITE)
  start(
    @CurrentUser() user: Principal,
    @FindingId() findingId: string,
  ): Promise<AnalysisDto> {
    return this.analyses.start(user, findingId);
  }

  @Get(':id')
  @Read()
  @ApiOperation({ summary: 'One analysis: its status, then its proposal.' })
  @ApiEnvelope(AnalysisDto)
  @ApiErrors(READ)
  get(
    @CurrentUser() user: Principal,
    @FindingId() findingId: string,
    @Id() id: string,
  ): Promise<AnalysisDto> {
    return this.analyses.get(user, findingId, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Execute()
  @ApiOperation({
    summary: 'Stop an analysis. Nothing it did is kept.',
    description: 'CONFLICT once it has ended.',
  })
  @ApiEnvelope(AnalysisDto)
  @ApiErrors(WRITE)
  cancel(
    @CurrentUser() user: Principal,
    @FindingId() findingId: string,
    @Id() id: string,
  ): Promise<AnalysisDto> {
    return this.analyses.cancel(user, findingId, id);
  }

  @Post(':id/review')
  @HttpCode(HttpStatus.OK)
  @Validate()
  @ApiOperation({
    summary: 'Decide about a proposal. It becomes the state of the finding.',
    description:
      'Once for each analysis: another decision needs another analysis. What the agent proposed is kept.',
  })
  @ApiEnvelope(AnalysisDto)
  @ApiErrors(WRITE)
  review(
    @CurrentUser() user: Principal,
    @FindingId() findingId: string,
    @Id() id: string,
    @Body() body: ReviewAnalysisDto,
  ): Promise<AnalysisDto> {
    return this.analyses.review(user, findingId, id, body);
  }
}
