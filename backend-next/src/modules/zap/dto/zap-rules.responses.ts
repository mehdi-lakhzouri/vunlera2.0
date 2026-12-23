import { ApiProperty } from '@nestjs/swagger';
import { ZapRisk, ZapRuleType, ZapSyncStatus } from './zap.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const NULLABLE_TEXT = { type: String, nullable: true } as const;
const NULLABLE_DATE = { type: Date, nullable: true } as const;
const NULLABLE_INTEGER = { type: 'integer', nullable: true } as const;
const COUNT = { type: 'integer' } as const;
const RULE_TYPE = { enum: ZapRuleType, enumName: 'ZapRuleType' } as const;
const RISK = {
  enum: ZapRisk,
  enumName: 'ZapRisk',
  nullable: true,
  description: 'Null: the documentation gives none.',
} as const;

export class ZapRuleListItemDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({
    type: 'integer',
    example: 10038,
    description: 'The scan rule. Several alerts can share it.',
  })
  pluginId!: number;
  @ApiProperty({
    example: '10038-1',
    description: 'One alert of the rule. Unique.',
  })
  alertRef!: string;
  @ApiProperty(RULE_TYPE) ruleType!: ZapRuleType;
  @ApiProperty({ example: 'Content Security Policy (CSP) Header Not Set' })
  pluginName!: string;
  @ApiProperty({
    example: 'Obsolete Content Security Policy (CSP) Header Found',
    description: 'Of the alert.',
  })
  name!: string;
  @ApiProperty({
    ...NULLABLE_TEXT,
    example: 'release',
    description: 'release, beta or alpha.',
  })
  maturity!: string | null;
  @ApiProperty(RISK) risk!: ZapRisk | null;
  @ApiProperty({ ...NULLABLE_INTEGER, example: 693 }) cweId!: number | null;
  @ApiProperty({ ...NULLABLE_INTEGER, example: 15 }) wascId!: number | null;
  @ApiProperty({ ...NULLABLE_TEXT, example: 'pscanrules' })
  addOnId!: string | null;
  @ApiProperty({ description: 'Installed in ZAP at the last synchronization.' })
  available!: boolean;
  @ApiProperty({
    ...NULLABLE_TEXT,
    example: 'https://www.zaproxy.org/docs/alerts/10038-1/',
  })
  documentationUrl!: string | null;
  @ApiProperty({ type: Date, description: 'Last change of the rule itself.' })
  updatedAt!: string;
}

export class ZapRuleDto extends ZapRuleListItemDto {
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Text of the ZAP project. Never render it as HTML.',
  })
  description!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Remediation. Never render it as HTML.',
  })
  solution!: string | null;
  @ApiProperty({ type: [String], example: ['https://www.w3.org/TR/CSP/'] })
  referenceUrls!: string[];
  @ApiProperty({ type: [String], example: ['OWASP_2021_A05'] }) tags!: string[];
  @ApiProperty({ ...NULLABLE_TEXT, example: '73.0.0' })
  addOnVersion!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Page of the rule in the manual of ZAP.',
  })
  helpUrl!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Commit of the documentation.',
  })
  documentationVersion!: string | null;
  @ApiProperty({ example: '2.17.1' }) zapVersion!: string;
  @ApiProperty() lastSyncedAt!: Date;
  @ApiProperty(NULLABLE_DATE) unavailableAt!: string | null;
  @ApiProperty() createdAt!: Date;
}

export class ZapRuleTypeCountDto {
  @ApiProperty(RULE_TYPE) type!: ZapRuleType;
  @ApiProperty(COUNT) count!: number;
}

export class ZapRiskCountDto {
  @ApiProperty(RISK) risk!: ZapRisk | null;
  @ApiProperty(COUNT) count!: number;
}

export class ZapRuleAddOnCountDto {
  @ApiProperty({ ...NULLABLE_TEXT, example: 'ascanrules' })
  addOnId!: string | null;
  @ApiProperty(COUNT) count!: number;
}

export class ZapRuleStatsDto {
  @ApiProperty({
    ...COUNT,
    description: 'Alerts, including the unavailable ones.',
  })
  total!: number;
  @ApiProperty(COUNT) available!: number;
  @ApiProperty(COUNT) unavailable!: number;
  @ApiProperty({
    ...COUNT,
    description: 'Available scan rules. The counts below are of alerts.',
  })
  plugins!: number;
  @ApiProperty(COUNT) undocumented!: number;
  @ApiProperty({ type: [ZapRuleTypeCountDto] }) byType!: ZapRuleTypeCountDto[];
  @ApiProperty({ type: [ZapRiskCountDto] }) byRisk!: ZapRiskCountDto[];
  @ApiProperty({ type: [ZapRuleAddOnCountDto] })
  byAddOn!: ZapRuleAddOnCountDto[];
}

export class ZapRulesSyncDto {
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
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Commit of the documentation.',
  })
  documentationVersion!: string | null;
}
