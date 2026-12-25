import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBody,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import { CurrentUser, RequirePermissions } from '../../core/auth/decorators';
import type { ForwardedBody } from '../ai/audited-calls.service';
import { ListScansQueryDto } from './dto/scan.query';
import {
  CreateScanDto,
  PreviewScanDto,
  UpdateScanDto,
} from './dto/scan.requests';
import {
  ScanDto,
  ScanListItemDto,
  ScanOptionsDto,
  ScanPreviewDto,
} from './dto/scan.responses';
import { ScansService } from './scans.service';

const READ = {
  400: 'VALIDATION_ERROR',
  403: 'FORBIDDEN, PROJECT_ACCESS_DENIED',
  404: 'NOT_FOUND, TARGET_NOT_FOUND, PROJECT_NOT_FOUND',
  503: 'AI_SERVICE_UNAVAILABLE',
};
const CLOSED = 'CONFLICT, TARGET_ARCHIVED, PROJECT_ARCHIVED';
const WRITE = { ...READ, 409: CLOSED };

const ProjectId = () => Param('projectId', ParseUUIDPipe);
const TargetId = () => Param('targetId', ParseUUIDPipe);
const Id = () => Param('id', ParseUUIDPipe);

/** For ADMIN, the owner and PENTESTER members. */
const Prepare = () => RequirePermissions({ passiveScan: ['execute'] });
const Read = () => RequirePermissions({ passiveScan: ['read'] });

@ApiTags('Scans')
@ApiCookieAuth()
@Controller({ path: 'scan-options', version: '1' })
export class ScanOptionsController {
  constructor(private readonly scans: ScansService) {}

  @Get()
  @Read()
  @ApiOperation({
    summary: 'Types, presets, limits, and which engines ZAP has.',
  })
  @ApiEnvelope(ScanOptionsDto)
  @ApiErrors({ 403: 'FORBIDDEN', 503: READ[503] })
  options(): Promise<ScanOptionsDto> {
    return this.scans.options();
  }
}

/** Prepares scans. No route starts one. */
@ApiTags('Scans')
@ApiCookieAuth()
@ApiParam({ name: 'projectId', format: 'uuid' })
@ApiParam({ name: 'targetId', format: 'uuid' })
@Controller({
  path: 'projects/:projectId/targets/:targetId/scans',
  version: '1',
})
export class ScansController {
  constructor(private readonly scans: ScansService) {}

  @Get()
  @Read()
  @ApiOperation({ summary: 'Search the scans of a target, newest first.' })
  @ApiEnvelope(ScanListItemDto, { list: true })
  @ApiErrors(READ)
  list(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Query() query: ListScansQueryDto,
  ): Promise<Paginated<ScanListItemDto>> {
    return this.scans.list(user, { projectId, targetId }, query);
  }

  @Post()
  @Prepare()
  @ApiOperation({ summary: 'Save a draft. Nothing is sent to ZAP.' })
  @ApiBody({ type: CreateScanDto })
  @ApiEnvelope(ScanDto, { status: 201 })
  @ApiErrors(WRITE)
  create(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Body() body: ForwardedBody,
  ): Promise<ScanDto> {
    return this.scans.create(user, { projectId, targetId }, body);
  }

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @Prepare()
  @ApiOperation({
    summary: 'The effective configuration, and what prevents its validation.',
    description: 'Saves nothing.',
  })
  @ApiBody({ type: PreviewScanDto })
  @ApiEnvelope(ScanPreviewDto)
  @ApiErrors(READ)
  preview(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Body() body: ForwardedBody,
  ): Promise<ScanPreviewDto> {
    return this.scans.preview(user, { projectId, targetId }, body);
  }

  @Get(':id')
  @Read()
  @ApiOperation({ summary: 'One scan and its configuration.' })
  @ApiEnvelope(ScanDto)
  @ApiErrors(READ)
  get(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<ScanDto> {
    return this.scans.get(user, { projectId, targetId }, id);
  }

  @Patch(':id')
  @Prepare()
  @ApiOperation({ summary: 'Change a draft. CONFLICT once it is validated.' })
  @ApiBody({ type: UpdateScanDto })
  @ApiEnvelope(ScanDto)
  @ApiErrors(WRITE)
  update(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
    @Body() body: ForwardedBody,
  ): Promise<ScanDto> {
    return this.scans.update(user, { projectId, targetId }, id, body);
  }

  @Post(':id/validate')
  @HttpCode(HttpStatus.OK)
  @Prepare()
  @ApiOperation({
    summary: 'Freeze the configuration of a draft.',
    description:
      'Needs an approved scope and an open testing period. Starts nothing.',
  })
  @ApiEnvelope(ScanDto)
  @ApiErrors({
    ...WRITE,
    409: `TARGET_SCOPE_NOT_APPROVED, ENGAGEMENT_NOT_OPEN, ${CLOSED}`,
  })
  validate(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<ScanDto> {
    return this.scans.validate(user, { projectId, targetId }, id);
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @Prepare()
  @ApiOperation({ summary: 'Put a scan away, read-only.' })
  @ApiEnvelope(ScanDto)
  @ApiErrors(WRITE)
  archive(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Id() id: string,
  ): Promise<ScanDto> {
    return this.scans.archive(user, { projectId, targetId }, id);
  }
}
