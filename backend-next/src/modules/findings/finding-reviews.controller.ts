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
import { FindingReviewsDto } from './dto/analysis.responses';
import { FindingAnalysesService } from './finding-analyses.service';

const FindingId = () => Param('findingId', ParseUUIDPipe);

@ApiTags('Findings')
@ApiCookieAuth()
@ApiParam({ name: 'findingId', format: 'uuid' })
@Controller({ path: 'findings/:findingId/reviews', version: '1' })
export class FindingReviewsController {
  constructor(private readonly analyses: FindingAnalysesService) {}

  @Get()
  @RequirePermissions({ finding: ['read'] })
  @ApiOperation({ summary: 'What people decided about a finding.' })
  @ApiEnvelope(FindingReviewsDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    403: 'FORBIDDEN',
    404: 'NOT_FOUND',
    503: 'AI_SERVICE_UNAVAILABLE',
  })
  list(
    @CurrentUser() user: Principal,
    @FindingId() findingId: string,
  ): Promise<FindingReviewsDto> {
    return this.analyses.reviews(user, findingId);
  }

  /** Then ADMIN, the owner and PENTESTER members: see ProjectAccessService. */
  @Post()
  @HttpCode(HttpStatus.OK)
  @RequirePermissions({ finding: ['validate'] })
  @ApiOperation({
    summary: 'Decide about a finding without the agent.',
    description:
      'For every kind of finding, even one that the agent does not support. It becomes the state of the finding, and the earlier decisions are kept. CONFLICT while an analysis asks a person: answer it instead.',
  })
  @ApiEnvelope(FindingReviewsDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    403: 'FORBIDDEN, PROJECT_ACCESS_DENIED',
    404: 'NOT_FOUND',
    409: 'CONFLICT, TARGET_ARCHIVED, PROJECT_ARCHIVED',
    503: 'AI_SERVICE_UNAVAILABLE',
  })
  decide(
    @CurrentUser() user: Principal,
    @FindingId() findingId: string,
    @Body() body: ReviewAnalysisDto,
  ): Promise<FindingReviewsDto> {
    return this.analyses.decide(user, findingId, body);
  }
}
