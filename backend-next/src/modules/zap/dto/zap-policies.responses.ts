import { ApiProperty } from '@nestjs/swagger';
import {
  ZapAlertThreshold,
  ZapAttackStrength,
  ZapMissingReason,
  ZapPolicySource,
  ZapPolicyStatus,
  ZapRisk,
  ZapStaleReason,
  ZapSyncStatus,
} from './zap.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const NULLABLE_TEXT = { type: String, nullable: true } as const;
const NULLABLE_DATE = { type: Date, nullable: true } as const;
const NULLABLE_INTEGER = { type: 'integer', nullable: true } as const;
const COUNT = { type: 'integer' } as const;
const PLUGIN_ID = { type: 'integer', example: 40012 } as const;
const SOURCE = { enum: ZapPolicySource, enumName: 'ZapPolicySource' } as const;
const STATUS = {
  enum: ZapPolicyStatus,
  enumName: 'ZapPolicyStatus',
  description:
    'UNAVAILABLE: ZAP no longer has it. STALE: ZAP changed since the last synchronization. INCOMPATIBLE: it enables rules that cannot run.',
} as const;

export class ZapPolicyListItemDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({
    example: 'Dev CICD',
    description: 'How ZAP identifies the policy. Unique.',
  })
  name!: string;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Official documentation. Null: it has none.',
  })
  description!: string | null;
  @ApiProperty({
    ...SOURCE,
    description: 'Deduced from the name: ZAP does not tell.',
  })
  source!: ZapPolicySource;
  @ApiProperty({
    ...NULLABLE_TEXT,
    example: 'scanpolicies',
    description: 'Add-on or image that ships the policy.',
  })
  sourceName!: string | null;
  @ApiProperty(STATUS) status!: ZapPolicyStatus;
  @ApiProperty(COUNT) enabledRules!: number;
  @ApiProperty(COUNT) disabledRules!: number;
  @ApiProperty({
    ...COUNT,
    description: 'Not in the catalog of rules, or no longer.',
  })
  missingRules!: number;
  @ApiProperty({ example: '2.17.1' }) zapVersion!: string;
  @ApiProperty({ type: Date, description: 'Last time ZAP had the policy.' })
  lastSyncedAt!: string;
  @ApiProperty({ type: Date, description: 'Last change of the policy itself.' })
  updatedAt!: string;
}

export class ZapPolicyDto extends ZapPolicyListItemDto {
  @ApiProperty({ description: 'SHA-256 of the configuration of its rules.' })
  configurationHash!: string;
  @ApiProperty({ description: 'In ZAP at the last synchronization.' })
  available!: boolean;
  @ApiProperty(NULLABLE_DATE) unavailableAt!: string | null;
  @ApiProperty({ type: Date }) createdAt!: string;
}

export class ZapPolicyAlertDto {
  @ApiProperty({ format: 'uuid', description: 'In the catalog of rules.' })
  id!: string;
  @ApiProperty({ example: '40012' }) alertRef!: string;
  @ApiProperty({ example: 'Cross Site Scripting (Reflected)' }) name!: string;
  @ApiProperty({ enum: ZapRisk, enumName: 'ZapRisk', nullable: true })
  risk!: ZapRisk | null;
  @ApiProperty({ ...NULLABLE_INTEGER, example: 79 }) cweId!: number | null;
}

export class ZapPolicyRuleDto {
  @ApiProperty(PLUGIN_ID) pluginId!: number;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({
    enum: ZapAttackStrength,
    enumName: 'ZapAttackStrength',
    description:
      'DEFAULT: that of the policy, which the API of ZAP does not tell.',
  })
  attackStrength!: ZapAttackStrength;
  @ApiProperty({
    enum: ZapAlertThreshold,
    enumName: 'ZapAlertThreshold',
    description: 'As above. OFF: disabled.',
  })
  alertThreshold!: ZapAlertThreshold;
  @ApiProperty({
    type: 'integer',
    isArray: true,
    description: 'Rules that must run before.',
  })
  dependencies!: number[];
  @ApiProperty() dependenciesAvailable!: boolean;
  @ApiProperty({
    description: 'ZAP has the rule, says the catalog of rules.',
  })
  available!: boolean;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Null, as what follows: not in the catalog of rules.',
  })
  name!: string | null;
  @ApiProperty({ ...NULLABLE_TEXT, example: 'release' })
  maturity!: string | null;
  @ApiProperty({ ...NULLABLE_TEXT, example: 'ascanrules' })
  addOnId!: string | null;
  @ApiProperty({ type: [ZapPolicyAlertDto] }) alerts!: ZapPolicyAlertDto[];
}

export class ZapMissingRuleDto {
  @ApiProperty(PLUGIN_ID) pluginId!: number;
  @ApiProperty({
    description: 'A missing rule only matters when it is enabled.',
  })
  enabled!: boolean;
  @ApiProperty({
    enum: ZapMissingReason,
    enumName: 'ZapMissingReason',
    description:
      'NOT_IN_CATALOG: the rules may need a synchronization. UNAVAILABLE: ZAP lost it.',
  })
  reason!: ZapMissingReason;
}

export class ZapUnmetRuleDto {
  @ApiProperty(PLUGIN_ID) pluginId!: number;
  @ApiProperty({
    type: 'integer',
    isArray: true,
    description: 'Those ZAP knows. The one it lacks has no ID.',
  })
  dependencies!: number[];
}

export class ZapPolicyCompatibilityDto {
  @ApiProperty({ format: 'uuid' }) policyId!: string;
  @ApiProperty(STATUS) status!: ZapPolicyStatus;
  @ApiProperty({
    description: 'Every enabled rule can run, says what was last read.',
  })
  compatible!: boolean;
  @ApiProperty({
    enum: ZapStaleReason,
    enumName: 'ZapStaleReason',
    isArray: true,
  })
  staleReasons!: ZapStaleReason[];
  @ApiProperty({ type: [ZapMissingRuleDto] })
  missingRules!: ZapMissingRuleDto[];
  @ApiProperty({ type: [ZapUnmetRuleDto] })
  unmetDependencies!: ZapUnmetRuleDto[];
  @ApiProperty({
    type: 'integer',
    isArray: true,
    description:
      'Installed rules that the policy did not have when it was read.',
  })
  unlistedRules!: number[];
  @ApiProperty({
    example: '2.17.1',
    description: 'Of the ZAP the policy was read from.',
  })
  zapVersion!: string;
  @ApiProperty({ ...NULLABLE_DATE, description: 'Null: never with this ZAP.' })
  policiesSyncedAt!: string | null;
  @ApiProperty(NULLABLE_DATE) rulesSyncedAt!: string | null;
}

export class ZapPolicyStatusCountDto {
  @ApiProperty(STATUS) status!: ZapPolicyStatus;
  @ApiProperty(COUNT) count!: number;
}

export class ZapPolicySourceCountDto {
  @ApiProperty(SOURCE) source!: ZapPolicySource;
  @ApiProperty(COUNT) count!: number;
}

export class ZapPolicyStatsDto {
  @ApiProperty(COUNT) total!: number;
  @ApiProperty({
    type: [ZapPolicyStatusCountDto],
    description: 'Every status, also at 0.',
  })
  byStatus!: ZapPolicyStatusCountDto[];
  @ApiProperty({
    type: [ZapPolicySourceCountDto],
    description: 'Every source, also at 0.',
  })
  bySource!: ZapPolicySourceCountDto[];
}

export class ZapPoliciesSyncDto {
  @ApiProperty({
    enum: ZapSyncStatus,
    enumName: 'ZapSyncStatus',
    nullable: true,
    description: 'Of the last attempt. Null: none with the configured ZAP.',
  })
  status!: ZapSyncStatus | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Why the last attempt failed. Always null except for ADMIN.',
  })
  message!: string | null;
  @ApiProperty(NULLABLE_DATE) lastAttemptAt!: string | null;
  @ApiProperty(NULLABLE_DATE) lastSuccessAt!: string | null;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'By the last success, as what follows.',
  })
  added!: number | null;
  @ApiProperty(NULLABLE_INTEGER) modified!: number | null;
  @ApiProperty(NULLABLE_INTEGER) unavailable!: number | null;
  @ApiProperty({ ...NULLABLE_TEXT, example: '2.17.1' })
  zapVersion!: string | null;
}
