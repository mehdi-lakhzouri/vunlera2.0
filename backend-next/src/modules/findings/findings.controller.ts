import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import {
  type Paginated,
  PaginationQueryDto,
} from '../../common/http/pagination';
import { CurrentUser, RequirePermissions } from '../../core/auth/decorators';
import { FindingFiltersDto, ListFindingsQueryDto } from './dto/finding.query';
import {
  FindingDto,
  FindingListItemDto,
  FindingOccurrenceDto,
  FindingStatsDto,
} from './dto/finding.responses';
import { FindingsService } from './findings.service';

const ERRORS = {
  400: 'VALIDATION_ERROR',
  403: 'FORBIDDEN',
  503: 'AI_SERVICE_UNAVAILABLE',
};
const ONE = { ...ERRORS, 404: 'NOT_FOUND' };
const Read = () => RequirePermissions({ finding: ['read'] });

/** To read only: the scans and the imports write the findings. */
@ApiTags('Findings')
@ApiCookieAuth()
@Controller({ path: 'findings', version: '1' })
export class FindingsController {
  constructor(private readonly findings: FindingsService) {}

  @Get()
  @Read()
  @ApiOperation({
    summary: 'Search the findings of every project that the user can open.',
    description:
      'Another project, target or scan gives an empty list. A finding is what a scanner observed: nobody confirmed it.',
  })
  @ApiEnvelope(FindingListItemDto, { list: true })
  @ApiErrors(ERRORS)
  list(
    @CurrentUser() user: Principal,
    @Query() query: ListFindingsQueryDto,
  ): Promise<Paginated<FindingListItemDto>> {
    return this.findings.list(user, query);
  }

  @Get('stats')
  @Read()
  @ApiOperation({
    summary: 'Count them, with the same access and the same filters.',
  })
  @ApiEnvelope(FindingStatsDto)
  @ApiErrors(ERRORS)
  stats(
    @CurrentUser() user: Principal,
    @Query() query: FindingFiltersDto,
  ): Promise<FindingStatsDto> {
    return this.findings.stats(user, query);
  }

  @Get(':id')
  @Read()
  @ApiOperation({ summary: 'One finding, with the documentation of its rule.' })
  @ApiEnvelope(FindingDto)
  @ApiErrors(ONE)
  get(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<FindingDto> {
    return this.findings.get(user, id);
  }

  @Get(':id/occurrences')
  @Read()
  @ApiOperation({
    summary: 'Every alert behind a finding, with its scan. Newest first.',
  })
  @ApiEnvelope(FindingOccurrenceDto, { list: true })
  @ApiErrors(ONE)
  occurrences(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<FindingOccurrenceDto>> {
    return this.findings.occurrences(user, id, query);
  }
}
