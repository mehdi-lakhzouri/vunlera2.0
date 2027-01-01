import { ApiProperty } from '@nestjs/swagger';
import { UserRef } from '../../../common/http/user-ref';
import { AuthMethod } from '../../auth-profiles/dto/auth-profile.enums';
import {
  ZapAlertThreshold,
  ZapAttackStrength,
  ZapCapabilityName,
} from '../../zap/dto/zap.enums';
import {
  ApiFormat,
  ApiOperationLeftOut,
  ScanBlocker,
  ScanError,
  ScanPreset,
  ScanStatus,
  ScanStep,
  ScanType,
} from './scan.enums';
import { ApiImportDto, AutoAnalysisDto } from './scan.requests';
import { ScanAttackRuleDto, ScanSummaryDto } from './scan.results';
import {
  ActiveScanDto,
  AjaxSpiderDto,
  ClientSpiderDto,
  PassiveScanDto,
  ScanSettingsDto,
  TraditionalSpiderDto,
} from './scan.settings';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const ID = { format: 'uuid' } as const;
const NULLABLE_ID = { type: String, format: 'uuid', nullable: true } as const;
const NULLABLE_DATE = { type: Date, nullable: true } as const;
const TYPE = { enum: ScanType, enumName: 'ScanType' } as const;
const PRESET = { enum: ScanPreset, enumName: 'ScanPreset' } as const;
const INTEGER = { type: 'integer' } as const;
const API_FORMAT = { enum: ApiFormat, enumName: 'ApiFormat' } as const;
const NOT_FOR_TYPE = 'Null: not for this type.';

export class ScanScopeDto {
  @ApiProperty({ ...INTEGER, minimum: 1 }) revision!: number;
  @ApiProperty({ maxLength: 2_048 }) baseUrl!: string;
  @ApiProperty({ type: [String] }) allowedOrigins!: string[];
  @ApiProperty({ type: [String] }) includePaths!: string[];
  @ApiProperty({ type: [String] }) excludePaths!: string[];
}

export class ScanPolicyReferenceDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'Of the policy when the scan was validated.' })
  configurationHash!: string;
}

export class EffectiveActiveRuleDto {
  @ApiProperty(INTEGER) pluginId!: number;
  @ApiProperty({ enum: ZapAttackStrength, enumName: 'ZapAttackStrength' })
  attackStrength!: ZapAttackStrength;
  @ApiProperty({ enum: ZapAlertThreshold, enumName: 'ZapAlertThreshold' })
  alertThreshold!: ZapAlertThreshold;
  @ApiProperty({ description: 'Not as in the policy.' }) changed!: boolean;
}

export class ScanProfileReferenceDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: AuthMethod, enumName: 'AuthMethod' })
  method!: AuthMethod;
  @ApiProperty(INTEGER) revision!: number;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Of the approved script that signs in, when there is one.',
  })
  scriptHash!: string | null;
}

export class ApiFileReferenceDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'SHA-256 of what was read in the file.' })
  contentHash!: string;
}

/** One of its address and its file. */
export class EffectiveApiImportDto {
  @ApiProperty(API_FORMAT) format!: ApiFormat;
  @ApiProperty({ type: String, nullable: true }) address!: string | null;
  @ApiProperty({ type: ApiFileReferenceDto, nullable: true })
  file!: ApiFileReferenceDto | null;
  @ApiProperty({
    description: 'Whether the operations that may change data are called.',
  })
  allowWrites!: boolean;
}

/** Always applied: no request can change them. */
export class ScanSafeguardsDto {
  @ApiProperty({ type: Boolean, enum: [true] }) onlyInScope!: true;
  @ApiProperty({ type: String, enum: ['STRICT'] }) scopeCheck!: 'STRICT';
  @ApiProperty({ type: Boolean, description: 'Always false.' })
  submitForms!: false;
  @ApiProperty({ type: Boolean, enum: [true] }) avoidLogout!: true;
}

export class EffectiveScanConfigurationDto {
  @ApiProperty({ ...INTEGER, enum: [1] }) version!: 1;
  @ApiProperty(TYPE) type!: ScanType;
  @ApiProperty(PRESET) preset!: ScanPreset;
  @ApiProperty() scope!: ScanScopeDto;
  @ApiProperty() traditionalSpider!: TraditionalSpiderDto;
  @ApiProperty({
    type: ClientSpiderDto,
    nullable: true,
    description: 'Null: an older active scan.',
  })
  clientSpider!: ClientSpiderDto | null;
  @ApiProperty({
    type: AjaxSpiderDto,
    nullable: true,
    description: 'Null: an older active scan.',
  })
  ajaxSpider!: AjaxSpiderDto | null;
  @ApiProperty({
    type: EffectiveApiImportDto,
    nullable: true,
    description: 'Null: no API is described.',
  })
  apiImport!: EffectiveApiImportDto | null;
  @ApiProperty({
    type: PassiveScanDto,
    nullable: true,
    description: NOT_FOR_TYPE,
  })
  passiveScan!: PassiveScanDto | null;
  @ApiProperty({ type: ScanPolicyReferenceDto, nullable: true })
  activePolicy!: ScanPolicyReferenceDto | null;
  @ApiProperty({
    type: ActiveScanDto,
    nullable: true,
    description: NOT_FOR_TYPE,
  })
  activeScan!: ActiveScanDto | null;
  @ApiProperty({
    type: [EffectiveActiveRuleDto],
    description: 'Those that run: the policy, with the changes of activeScan.',
  })
  activeRules!: EffectiveActiveRuleDto[];
  @ApiProperty({
    type: ScanProfileReferenceDto,
    nullable: true,
    description: 'Null: anonymous.',
  })
  authentication!: ScanProfileReferenceDto | null;
  @ApiProperty() safeguards!: ScanSafeguardsDto;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Of the ZAP it was checked against.',
  })
  zapVersion!: string | null;
}

export class ScanListItemDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(ID) projectId!: string;
  @ApiProperty(ID) targetId!: string;
  @ApiProperty() name!: string;
  @ApiProperty(TYPE) type!: ScanType;
  @ApiProperty(PRESET) preset!: ScanPreset;
  @ApiProperty({
    enum: ScanStatus,
    enumName: 'ScanStatus',
    description: 'READY: validated, and its configuration no longer changes.',
  })
  status!: ScanStatus;
  @ApiProperty(NULLABLE_ID) policyId!: string | null;
  @ApiProperty(NULLABLE_ID) authProfileId!: string | null;
  @ApiProperty({
    type: ApiImportDto,
    nullable: true,
    description: 'Null: only what the spiders find.',
  })
  apiImport!: ApiImportDto | null;
  @ApiProperty({
    enum: ScanStep,
    enumName: 'ScanStep',
    nullable: true,
    description: 'Null when the scan does not run.',
  })
  step!: ScanStep | null;
  @ApiProperty({
    ...INTEGER,
    nullable: true,
    description:
      'Of the step, in percent, as ZAP estimates it. Null: unknown. 100 does not mean that everything was found.',
  })
  progress!: number | null;
  @ApiProperty({
    enum: ScanError,
    enumName: 'ScanError',
    nullable: true,
    description: 'Why it failed, or did not end in time.',
  })
  error!: ScanError | null;
  @ApiProperty({
    type: ScanSummaryDto,
    nullable: true,
    description: 'Null until it runs.',
  })
  summary!: ScanSummaryDto | null;
  @ApiProperty(NULLABLE_DATE) queuedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) startedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) finishedAt!: string | null;
  @ApiProperty({
    ...INTEGER,
    nullable: true,
    description: 'So far, for a running scan.',
  })
  durationSeconds!: number | null;
  @ApiProperty(NULLABLE_DATE) validatedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) archivedAt!: string | null;
  @ApiProperty({
    ...NULLABLE_DATE,
    description: 'Not null: the report of a scan that ran elsewhere.',
  })
  importedAt!: string | null;
  @ApiProperty(NULLABLE_ID) createdBy!: string | null;
  @ApiProperty({ type: Date }) createdAt!: string;
  @ApiProperty({ type: Date }) updatedAt!: string;
}

/** Out of its target, a scan says where it belongs. */
export class ScanSearchItemDto extends ScanListItemDto {
  @ApiProperty() projectName!: string;
  @ApiProperty() targetName!: string;
  @ApiProperty({
    type: UserRef,
    nullable: true,
    description: 'Null: a deleted account.',
  })
  creator!: UserRef | null;
  @ApiProperty({
    description: 'Whether the user may change or run the scans of this target.',
  })
  canEdit!: boolean;
}

export class ScanDto extends ScanListItemDto {
  @ApiProperty({
    type: [ScanAttackRuleDto],
    nullable: true,
    description:
      'Null until the scan is over, or when nothing was attacked or recorded.',
  })
  attackRules!: ScanAttackRuleDto[] | null;
  @ApiProperty({ type: ScanSettingsDto, nullable: true })
  customization!: ScanSettingsDto | null;
  @ApiProperty({
    type: AutoAnalysisDto,
    nullable: true,
    description: 'Null: no analysis starts by itself.',
  })
  autoAnalysis!: AutoAnalysisDto | null;
  @ApiProperty({
    type: EffectiveScanConfigurationDto,
    nullable: true,
    description: 'Null until the validation, and never changed after it.',
  })
  effectiveConfiguration!: EffectiveScanConfigurationDto | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'SHA-256 of the effective configuration.',
  })
  configurationHash!: string | null;
  @ApiProperty(NULLABLE_ID) validatedBy!: string | null;
  @ApiProperty(NULLABLE_ID) startedBy!: string | null;
  @ApiProperty(NULLABLE_DATE) cancelRequestedAt!: string | null;
  @ApiProperty(NULLABLE_ID) updatedBy!: string | null;
}

export class ScanIssueDto {
  @ApiProperty() field!: string;
  @ApiProperty() message!: string;
}

export class ApiOperationDto {
  @ApiProperty({ example: 'GET' }) method!: string;
  @ApiProperty({ description: 'Its path, or its name for SOAP.' })
  name!: string;
  @ApiProperty({
    enum: ApiOperationLeftOut,
    enumName: 'ApiOperationLeftOut',
    nullable: true,
    description: 'Null: ZAP calls it.',
  })
  leftOut!: ApiOperationLeftOut | null;
}

/** What a file describes, and what the scan would call of it. */
export class ApiOperationsDto {
  @ApiProperty({ type: String, nullable: true }) title!: string | null;
  @ApiProperty(INTEGER) kept!: number;
  @ApiProperty(INTEGER) total!: number;
  @ApiProperty({
    type: [ApiOperationDto],
    description: 'The first ones, those kept before.',
  })
  operations!: ApiOperationDto[];
}

export class ApiDescriptionDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(API_FORMAT) format!: ApiFormat;
  @ApiProperty() fileName!: string;
  @ApiProperty({ description: 'SHA-256 of what was read in the file.' })
  contentHash!: string;
  @ApiProperty({ type: Date }) createdAt!: string;
}

export class ScanPreviewDto {
  @ApiProperty() configuration!: EffectiveScanConfigurationDto;
  @ApiProperty({
    type: ApiOperationsDto,
    nullable: true,
    description: 'Null without a file: only the scan reads an address.',
  })
  api!: ApiOperationsDto | null;
  @ApiProperty({
    type: [ScanIssueDto],
    description: 'What prevents the validation. Empty: nothing.',
  })
  issues!: ScanIssueDto[];
  @ApiProperty({
    type: [ScanIssueDto],
    description: 'What the user did not ask for. It prevents nothing.',
  })
  notices!: ScanIssueDto[];
}

export class ScanBlockerDto {
  @ApiProperty({ enum: ScanBlocker, enumName: 'ScanBlocker' })
  code!: ScanBlocker;
  @ApiProperty({
    type: [String],
    description: 'For ADD_ONS_MISSING, and for ADMIN only.',
  })
  missingAddOns!: string[];
}

export class ScanTypeOptionDto {
  @ApiProperty(TYPE) type!: ScanType;
  @ApiProperty() passiveScan!: boolean;
  @ApiProperty({ description: 'It needs a policy.' }) activeScan!: boolean;
  @ApiProperty({
    type: ScanBlockerDto,
    nullable: true,
    description: 'What to fix first before this type can run. Null: nothing.',
  })
  blocker!: ScanBlockerDto | null;
}

export class ScanPresetOptionDto {
  @ApiProperty(PRESET) preset!: ScanPreset;
  @ApiProperty({ description: 'Where the customization starts, for CUSTOM.' })
  settings!: ScanSettingsDto;
}

export class ScanLimitDto {
  @ApiProperty({ example: 'traditionalSpider.maxDepth' }) field!: string;
  @ApiProperty(INTEGER) minimum!: number;
  @ApiProperty(INTEGER) maximum!: number;
}

export class ScanEngineDto {
  @ApiProperty({ enum: ZapCapabilityName, enumName: 'ZapCapabilityName' })
  engine!: ZapCapabilityName;
  @ApiProperty({ description: 'In ZAP, says its last check.' })
  available!: boolean;
}

export class ScanOptionsDto {
  @ApiProperty({ type: [ScanTypeOptionDto] }) types!: ScanTypeOptionDto[];
  @ApiProperty({ type: [ScanPresetOptionDto] }) presets!: ScanPresetOptionDto[];
  @ApiProperty({ type: [ScanLimitDto] }) limits!: ScanLimitDto[];
  @ApiProperty({ type: [ScanEngineDto] }) engines!: ScanEngineDto[];
}
