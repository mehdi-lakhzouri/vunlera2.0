import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import { CurrentUser } from '../../core/auth/decorators';
import type { ForwardedBody } from '../ai/audited-calls.service';
import { ListScansQueryDto, SearchScansQueryDto } from './dto/scan.query';
import {
  AddApiDescriptionDto,
  CreateScanDto,
  ImportScanDto,
  PreviewScanDto,
  UpdateScanDto,
} from './dto/scan.requests';
import {
  ApiDescriptionDto,
  ScanDto,
  ScanListItemDto,
  ScanOptionsDto,
  ScanPreviewDto,
  ScanSearchItemDto,
} from './dto/scan.responses';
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

const REPORT_BYTES = 10 * 1024 * 1024;
const API_DESCRIPTION_BYTES = 5 * 1024 * 1024;

@ApiTags('Scans')
@ApiCookieAuth()
@Controller({ path: 'scan-options', version: '1' })
export class ScanOptionsController {
  constructor(private readonly scans: ScansService) {}

  @Get()
  @Read()
  @ApiOperation({
    summary: 'Types and why some cannot run, presets, limits, engines of ZAP.',
  })
  @ApiEnvelope(ScanOptionsDto)
  @ApiErrors({ 403: 'FORBIDDEN', 503: READ[503] })
  options(@CurrentUser() user: Principal): Promise<ScanOptionsDto> {
    return this.scans.options(user);
  }
}

@ApiTags('Scans')
@ApiCookieAuth()
@Controller({ path: 'scans', version: '1' })
export class ScanSearchController {
  constructor(private readonly scans: ScansService) {}

  @Get()
  @Read()
  @ApiOperation({
    summary: 'Search the scans of every project that the user can open.',
    description: 'Another project or target gives an empty list.',
  })
  @ApiEnvelope(ScanSearchItemDto, { list: true })
  @ApiErrors({ 400: READ[400], 403: 'FORBIDDEN', 503: READ[503] })
  search(
    @CurrentUser() user: Principal,
    @Query() query: SearchScansQueryDto,
  ): Promise<Paginated<ScanSearchItemDto>> {
    return this.scans.searchAll(user, query);
  }
}

/** Prepares the scans: see scan-runs.controller.ts for what they do. */
@ApiTags('Scans')
@ApiCookieAuth()
@ApiParam({ name: 'projectId', format: 'uuid' })
@ApiParam({ name: 'targetId', format: 'uuid' })
@Controller({ path: SCANS_PATH, version: '1' })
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

  @Post('import')
  @Prepare()
  // After the guards, unlike the other bodies: this one is large.
  @UseInterceptors(
    FileInterceptor('report', { limits: { fileSize: REPORT_BYTES } }),
  )
  @ApiOperation({
    summary: 'Keep the report of a scan that ran in another ZAP.',
    description:
      'It becomes a COMPLETED scan with the alerts that are inside the approved scope. The file itself is stored too.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: ImportScanDto })
  @ApiEnvelope(ScanDto, { status: 201 })
  @ApiErrors({
    ...WRITE,
    409: `TARGET_SCOPE_NOT_APPROVED, ${CLOSED}`,
    413: 'PAYLOAD_TOO_LARGE',
  })
  import(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Body() { name }: ForwardedBody,
    @UploadedFile() report?: { buffer: Buffer },
  ): Promise<ScanDto> {
    const place = { projectId, targetId };
    return this.scans.import(user, place, name, report?.buffer);
  }

  @Post('api-descriptions')
  @Prepare()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: API_DESCRIPTION_BYTES },
      defParamCharset: 'utf8',
    }),
  )
  @ApiOperation({
    summary: 'Keep the file that describes an API, for `apiImport`.',
    description:
      'Nothing is called. The file is erased after a day when no scan uses it.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: AddApiDescriptionDto })
  @ApiEnvelope(ApiDescriptionDto, { status: 201 })
  @ApiErrors({ ...WRITE, 413: 'PAYLOAD_TOO_LARGE' })
  addApiDescription(
    @CurrentUser() user: Principal,
    @ProjectId() projectId: string,
    @TargetId() targetId: string,
    @Body() { format }: ForwardedBody,
    @UploadedFile() file?: { buffer: Buffer; originalname: string },
  ): Promise<ApiDescriptionDto> {
    const place = { projectId, targetId };
    return this.scans.addApiDescription(user, place, format, file);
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
  @ApiOperation({ summary: 'Put a scan away, read-only. Not while it runs.' })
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
