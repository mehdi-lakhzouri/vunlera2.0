import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import { CurrentUser } from '../../core/auth/decorators';
import {
  ListScanAlertsQueryDto,
  ListScanResourcesQueryDto,
  ScanSiteTreeQueryDto,
} from './dto/scan.query';
import { ScanDto } from './dto/scan.responses';
import {
  ScanAlertDto,
  ScanResourceDto,
  ScanSiteNodeDto,
} from './dto/scan.results';
import {
  CLOSED,
  Id,
  Prepare,
  ProjectId,
  Read,
  READ,
  SCANS_PATH,
  TargetId,
  WRITE,
} from './scan-routes';
import { ScansService } from './scans.service';

/** Starts and stops the scans, and tells what they found. */
@ApiTags('Scans')
@ApiCookieAuth()
@ApiParam({ name: 'projectId', format: 'uuid' })
@ApiParam({ name: 'targetId', format: 'uuid' })
@Controller({ path: SCANS_PATH, version: '1' })
export class ScanRunsController {
  constructor(private readonly scans: ScansService) {}

  @Post(':id/start')
  @HttpCode(HttpStatus.ACCEPTED)
  @Prepare()
  @ApiOperation({
    summary: 'Run a validated scan, once.',
    description:
      'Answers at once: read the scan again to follow it. Needs a LOCAL or LAB target, an approved scope, an open testing period, and a free ZAP that cannot reach the Internet.',
  })
  @ApiEnvelope(ScanDto, { status: 202 })
  @ApiErrors({
    ...WRITE,
    409: `TARGET_NOT_A_LAB, TARGET_SCOPE_NOT_APPROVED, ENGAGEMENT_NOT_OPEN, ${CLOSED}`,
  })
  start(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<ScanDto> {
    return this.scans.start(user, { projectId, targetId }, id);
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @Prepare()
  @ApiOperation({
    summary: 'Stop a scan. What it found is kept.',
    description:
      'CANCEL_REQUESTED until ZAP confirms that it stopped. Can be sent again.',
  })
  @ApiEnvelope(ScanDto)
  @ApiErrors({ ...READ, 409: 'CONFLICT, PROJECT_ARCHIVED' })
  cancel(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<ScanDto> {
    return this.scans.cancel(user, { projectId, targetId }, id);
  }

  @Get(':id/resources')
  @Read()
  @ApiOperation({ summary: 'What the spiders found, inside the scope.' })
  @ApiEnvelope(ScanResourceDto, { list: true })
  @ApiErrors(READ)
  resources(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Query() query: ListScanResourcesQueryDto,
  ): Promise<Paginated<ScanResourceDto>> {
    const path = `/${id}/resources`;
    return this.scans.search(user, { projectId, targetId }, path, query);
  }

  @Get(':id/site-tree')
  @Read()
  @ApiOperation({ summary: 'One level of the tree of the resources.' })
  @ApiEnvelope(ScanSiteNodeDto, { list: true })
  @ApiErrors(READ)
  siteTree(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Query() { parent }: ScanSiteTreeQueryDto,
  ): Promise<ScanSiteNodeDto[]> {
    return this.scans.siteTree(user, { projectId, targetId }, id, parent);
  }

  @Get(':id/alerts')
  @Read()
  @ApiOperation({
    summary: 'What ZAP reported, the most serious first.',
    description: 'As ZAP gave it: nobody has reviewed these alerts.',
  })
  @ApiEnvelope(ScanAlertDto, { list: true })
  @ApiErrors(READ)
  alerts(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Query() query: ListScanAlertsQueryDto,
  ): Promise<Paginated<ScanAlertDto>> {
    const path = `/${id}/alerts`;
    return this.scans.search(user, { projectId, targetId }, path, query);
  }
}
