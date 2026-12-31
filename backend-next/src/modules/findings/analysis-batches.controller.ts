import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import { CurrentUser, RequirePermissions } from '../../core/auth/decorators';
import { AnalysisBatchesService } from './analysis-batches.service';
import { SelectedFindingsDto } from './dto/analysis.requests';
import {
  AnalysisPreviewDto,
  StartedAnalysesDto,
  StoppedAnalysesDto,
} from './dto/analysis.responses';

const ERRORS = {
  400: 'VALIDATION_ERROR',
  403: 'FORBIDDEN',
  503: 'AI_SERVICE_UNAVAILABLE',
};

@ApiTags('Findings')
@ApiCookieAuth()
@RequirePermissions({ aiAgent: ['execute'] })
@Controller({ path: 'findings/analyses', version: '1' })
export class AnalysisBatchesController {
  constructor(private readonly batches: AnalysisBatchesService) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Which of these findings can be analysed, and why not the others.',
    description: 'It starts nothing.',
  })
  @ApiEnvelope(AnalysisPreviewDto)
  @ApiErrors(ERRORS)
  preview(
    @CurrentUser() user: Principal,
    @Body() { findingIds }: SelectedFindingsDto,
  ): Promise<AnalysisPreviewDto> {
    return this.batches.preview(user, findingIds);
  }

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Ask the Validation Agent to assess several findings.',
    description:
      'It reads what is already stored: no scan starts. Each finding has its own analysis, behind the scans and the single analyses in the queue. What cannot be analysed is left out, and told.',
  })
  @ApiEnvelope(StartedAnalysesDto, { status: 202 })
  @ApiErrors({ ...ERRORS, 409: 'CONFLICT' })
  start(
    @CurrentUser() user: Principal,
    @Body() { findingIds }: SelectedFindingsDto,
  ): Promise<StartedAnalysesDto> {
    return this.batches.start(user, findingIds);
  }

  @Post('cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Stop the analyses of these findings that are not over.',
    description:
      'Those that ended keep their proposal, and one that asks a person is not discarded.',
  })
  @ApiEnvelope(StoppedAnalysesDto)
  @ApiErrors(ERRORS)
  cancel(
    @CurrentUser() user: Principal,
    @Body() { findingIds }: SelectedFindingsDto,
  ): Promise<StoppedAnalysesDto> {
    return this.batches.cancel(user, findingIds);
  }
}
