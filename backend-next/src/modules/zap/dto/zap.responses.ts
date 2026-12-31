import { ApiProperty } from '@nestjs/swagger';
import {
  ZapAddOnsChangeStatus,
  ZapCallbackProblem,
  ZapCallbackService,
  ZapCapabilityName,
  ZapStatus,
} from './zap.enums';

/**
 * Documentation of what the Python service answers, forwarded unchanged. The test
 * ai-live.e2e-spec.ts fails when one of these classes no longer matches it.
 */
const NULLABLE_TEXT = { type: String, nullable: true } as const;
const NULLABLE_DATE = { type: Date, nullable: true } as const;
const NULLABLE_INTEGER = { type: 'integer', nullable: true } as const;
const NULLABLE_ID = { ...NULLABLE_TEXT, format: 'uuid' } as const;
const STATUS = {
  enum: ZapStatus,
  enumName: 'ZapStatus',
  nullable: true,
  description:
    'Of the last check. Null: not checked since the settings changed.',
} as const;
const STALE = {
  description: 'From an earlier check: the last one could not refresh it.',
} as const;

/** Never the API key, not even a part of it. */
export class ZapSettingsDto {
  @ApiProperty() configured!: boolean;
  @ApiProperty({ ...NULLABLE_TEXT, example: 'http://192.0.2.10:8080' })
  baseUrl!: string | null;
  @ApiProperty({ ...NULLABLE_INTEGER, example: 5 })
  timeoutSeconds!: number | null;
  @ApiProperty() enabled!: boolean;
  @ApiProperty(NULLABLE_ID) createdBy!: string | null;
  @ApiProperty(NULLABLE_ID) updatedBy!: string | null;
  @ApiProperty(NULLABLE_DATE) createdAt!: string | null;
  @ApiProperty(NULLABLE_DATE) updatedAt!: string | null;
}

/** Never the token, not even a part of it. */
export class ZapCallbacksDto {
  @ApiProperty({ enum: ZapCallbackService, enumName: 'ZapCallbackService' })
  service!: ZapCallbackService;
  @ApiProperty({
    enum: ZapCallbackProblem,
    enumName: 'ZapCallbackProblem',
    nullable: true,
    description:
      'Why the scans cannot use it yet. Null: they do, unless it is OFF.',
  })
  problem!: ZapCallbackProblem | null;
  @ApiProperty({ ...NULLABLE_TEXT, example: 'zap.example.com' })
  address!: string | null;
  @ApiProperty({ ...NULLABLE_INTEGER, example: 9095 }) port!: number | null;
  @ApiProperty({ ...NULLABLE_TEXT, example: null }) server!: string | null;
  @ApiProperty() hasToken!: boolean;
}

export class ZapStatusDto {
  @ApiProperty(STATUS) status!: ZapStatus | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    example: null,
    description: 'What is wrong. Names neither the address nor the key.',
  })
  message!: string | null;
  @ApiProperty({ ...NULLABLE_TEXT, example: '2.17.1' })
  version!: string | null;
  @ApiProperty({ ...NULLABLE_INTEGER, example: 12 }) latencyMs!: number | null;
  @ApiProperty({
    type: Boolean,
    nullable: true,
    description: 'False: ZAP also obeys callers without a key.',
  })
  apiKeyRequired!: boolean | null;
  @ApiProperty(NULLABLE_DATE) lastCheckedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) lastSuccessAt!: string | null;
  @ApiProperty(NULLABLE_DATE) lastFailureAt!: string | null;
  @ApiProperty(STALE) stale!: boolean;
}

export class ZapVersionDto {
  @ApiProperty({ ...NULLABLE_TEXT, example: '2.17.1' })
  version!: string | null;
  @ApiProperty(NULLABLE_DATE) retrievedAt!: string | null;
  @ApiProperty(STALE) stale!: boolean;
}

export class ZapAddOnDto {
  @ApiProperty({ example: 'ascanrules' }) id!: string;
  @ApiProperty({ example: 'Active scanner rules' }) name!: string;
  @ApiProperty({ example: '75.0.0' }) version!: string;
  @ApiProperty({
    example: 'release',
    description: 'Maturity: release, beta or alpha.',
  })
  status!: string;
}

export class ZapManagedAddOnDto {
  @ApiProperty({ example: 'oast' }) id!: string;
  @ApiProperty({
    example: 'OAST Support',
    description: 'Its identifier, when ZAP tells no name.',
  })
  name!: string;
  @ApiProperty({
    ...NULLABLE_TEXT,
    example: 'beta',
    description: 'Maturity: release, beta or alpha.',
  })
  status!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    example: '0.26.0',
    description: 'Null: not installed.',
  })
  installedVersion!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    example: '0.27.0',
    description: 'Null: ZAP offers nothing newer.',
  })
  availableVersion!: string | null;
  @ApiProperty({
    enum: ZapCapabilityName,
    enumName: 'ZapCapabilityName',
    isArray: true,
    description: 'Those that need it.',
  })
  capabilities!: ZapCapabilityName[];
  @ApiProperty({
    description:
      'It only brings Beta or Alpha rules. They never run unless a scan asks.',
  })
  experimentalRules!: boolean;
}

export class ZapAddOnsChangeDto {
  @ApiProperty({ type: [String], example: ['oast'] }) addOns!: string[];
  @ApiProperty({
    enum: ZapAddOnsChangeStatus,
    enumName: 'ZapAddOnsChangeStatus',
  })
  status!: ZapAddOnsChangeStatus;
  @ApiProperty({ ...NULLABLE_TEXT, example: null }) message!: string | null;
  @ApiProperty() startedAt!: Date;
  @ApiProperty(NULLABLE_DATE) endedAt!: string | null;
}

export class ZapAddOnsDto {
  @ApiProperty(STATUS) status!: ZapStatus | null;
  @ApiProperty({ type: [ZapAddOnDto] }) addOns!: ZapAddOnDto[];
  @ApiProperty(NULLABLE_DATE) retrievedAt!: string | null;
  @ApiProperty(STALE) stale!: boolean;
  @ApiProperty({
    type: [ZapManagedAddOnDto],
    description: 'Those that Vunlera uses. Empty until the add-ons are known.',
  })
  managed!: ZapManagedAddOnDto[];
  @ApiProperty({ description: 'False: ZAP could not read its marketplace.' })
  updatesKnown!: boolean;
  @ApiProperty({
    type: ZapAddOnsChangeDto,
    nullable: true,
    description: 'The last installation.',
  })
  change!: ZapAddOnsChangeDto | null;
}

export class ZapCapabilityDto {
  @ApiProperty({ enum: ZapCapabilityName, enumName: 'ZapCapabilityName' })
  name!: ZapCapabilityName;
  @ApiProperty() available!: boolean;
  @ApiProperty({ type: [String], example: [] }) missingAddOns!: string[];
}

export class ZapCapabilitiesDto {
  @ApiProperty(STATUS) status!: ZapStatus | null;
  @ApiProperty({
    type: [ZapCapabilityDto],
    description: 'Empty until the add-ons are known.',
  })
  capabilities!: ZapCapabilityDto[];
  @ApiProperty(NULLABLE_DATE) retrievedAt!: string | null;
  @ApiProperty(STALE) stale!: boolean;
}

export class ZapCapabilitySummaryDto {
  @ApiProperty({ enum: ZapCapabilityName, enumName: 'ZapCapabilityName' })
  name!: ZapCapabilityName;
  @ApiProperty() available!: boolean;
}

/**
 * What every signed-in user may know about ZAP. A field added here is shown to all
 * roles: no address, key or error.
 */
export class ZapSummaryDto {
  @ApiProperty({ description: 'ZAP answered the last check and is enabled.' })
  available!: boolean;
  @ApiProperty({ ...NULLABLE_TEXT, example: '2.17.1' })
  version!: string | null;
  @ApiProperty({ type: [ZapCapabilitySummaryDto] })
  capabilities!: ZapCapabilitySummaryDto[];
}
