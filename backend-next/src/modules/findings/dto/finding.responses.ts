import { ApiProperty } from '@nestjs/swagger';
import {
  ScanAlertConfidence,
  ScanStatus,
  ScanType,
} from '../../scans/dto/scan.enums';
import { ScanAlertCountsDto } from '../../scans/dto/scan.results';
import { ZapRisk } from '../../zap/dto/zap.enums';
import { AnalysisState, FindingVerdict } from './analysis.enums';
import {
  EvidenceCompleteness,
  FindingExchangeKind,
  FindingReviewState,
  FindingSource,
  FindingTracking,
} from './finding.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const ID = { format: 'uuid' } as const;
const INTEGER = { type: 'integer' } as const;
const NULLABLE_INTEGER = { type: 'integer', nullable: true } as const;
const NULLABLE_TEXT = { type: String, nullable: true } as const;
const SEVERITY = { enum: ZapRisk, enumName: 'ZapRisk' } as const;
const CONFIDENCE = {
  enum: ScanAlertConfidence,
  enumName: 'ScanAlertConfidence',
} as const;

/** What the Python service knows. It does not have the names. */
export class FindingRecordDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(ID) projectId!: string;
  @ApiProperty(ID) targetId!: string;
  @ApiProperty({ enum: FindingSource, enumName: 'FindingSource' })
  source!: FindingSource;
  @ApiProperty(INTEGER) pluginId!: number;
  @ApiProperty({ example: '10038-1', description: 'Of the catalog of rules.' })
  alertRef!: string;
  @ApiProperty() title!: string;
  @ApiProperty({
    ...SEVERITY,
    description: 'The highest that the scanner gave.',
  })
  severity!: ZapRisk;
  @ApiProperty({
    ...CONFIDENCE,
    description: 'Of the scanner. It is not a verdict.',
  })
  confidence!: ScanAlertConfidence;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Null: the scanner did not tell.',
  })
  cweId!: number | null;
  @ApiProperty(NULLABLE_INTEGER) wascId!: number | null;
  @ApiProperty({
    description:
      'A page without the values of its query, or the origin for a finding of the whole site.',
  })
  url!: string;
  @ApiProperty({ description: 'A setting of the site, not of one page.' })
  siteWide!: boolean;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Null: of the whole site, or unknown.',
  })
  method!: string | null;
  @ApiProperty(NULLABLE_TEXT) param!: string | null;
  @ApiProperty({ type: Date }) firstSeenAt!: string;
  @ApiProperty({
    type: Date,
    description: 'Not seen since does not mean fixed.',
  })
  lastSeenAt!: string;
  @ApiProperty({
    enum: FindingReviewState,
    enumName: 'FindingReviewState',
    description: 'What a person decided. No scan changes it.',
  })
  reviewState!: FindingReviewState;
  @ApiProperty({
    enum: FindingTracking,
    enumName: 'FindingTracking',
    description: 'RECURRING: seen by several scans.',
  })
  tracking!: FindingTracking;
  @ApiProperty({ ...INTEGER, description: 'Alerts of the scanner.' })
  occurrenceCount!: number;
  @ApiProperty(INTEGER) scanCount!: number;
  @ApiProperty({ ...INTEGER, description: 'Different addresses.' })
  resourceCount!: number;
}

/** As a list has it. */
export class FindingRowDto extends FindingRecordDto {
  @ApiProperty({ enum: AnalysisState, enumName: 'AnalysisState' })
  analysisState!: AnalysisState;
  @ApiProperty({
    ...NULLABLE_TEXT,
    ...ID,
    description: 'The latest one that nobody stopped.',
  })
  analysisId!: string | null;
  @ApiProperty({
    enum: FindingVerdict,
    enumName: 'FindingVerdict',
    nullable: true,
    description:
      'What the agent proposed last. It is neither the confidence of the scanner nor the decision of a person.',
  })
  aiVerdict!: FindingVerdict | null;
}

/** Observed by a scanner. Nobody confirmed that it is a vulnerability. */
export class FindingListItemDto extends FindingRowDto {
  @ApiProperty() projectName!: string;
  @ApiProperty() targetName!: string;
}

export class FindingDto extends FindingRecordDto {
  @ApiProperty() projectName!: string;
  @ApiProperty() targetName!: string;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Of the rule. Null: the catalog has no documentation.',
  })
  description!: string | null;
  @ApiProperty(NULLABLE_TEXT) remediation!: string | null;
  @ApiProperty({ type: [String] }) referenceUrls!: string[];
  @ApiProperty(NULLABLE_TEXT) documentationUrl!: string | null;
}

export class FindingConfidenceCountsDto {
  @ApiProperty(INTEGER) falsePositive!: number;
  @ApiProperty(INTEGER) low!: number;
  @ApiProperty(INTEGER) medium!: number;
  @ApiProperty(INTEGER) high!: number;
  @ApiProperty(INTEGER) confirmed!: number;
}

/** Counts findings, not alerts. */
export class FindingStatsDto {
  @ApiProperty(INTEGER) total!: number;
  @ApiProperty() severities!: ScanAlertCountsDto;
  @ApiProperty() confidences!: FindingConfidenceCountsDto;
  @ApiProperty({ ...INTEGER, description: 'Seen by one scan.' })
  new!: number;
  @ApiProperty({ ...INTEGER, description: 'Seen by several scans.' })
  recurring!: number;
}

export class FindingOccurrenceScanDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ScanType, enumName: 'ScanType' }) type!: ScanType;
  @ApiProperty({ enum: ScanStatus, enumName: 'ScanStatus' })
  status!: ScanStatus;
  @ApiProperty({ description: 'It did not look at everything.' })
  partial!: boolean;
  @ApiProperty({ description: 'From the report of another ZAP.' })
  imported!: boolean;
}

export class FindingOccurrenceDto {
  @ApiProperty({ ...ID, description: 'The alert, among those of the scan.' })
  alertId!: string;
  @ApiProperty() scan!: FindingOccurrenceScanDto;
  @ApiProperty({
    type: Date,
    description: 'The end of the scan, or the date of the imported report.',
  })
  seenAt!: string;
  @ApiProperty() title!: string;
  @ApiProperty(SEVERITY) severity!: ZapRisk;
  @ApiProperty(CONFIDENCE) confidence!: ScanAlertConfidence;
  @ApiProperty({ description: 'Its secrets are masked.' }) url!: string;
  @ApiProperty() method!: string;
  @ApiProperty(NULLABLE_TEXT) param!: string | null;
}

/** Written by the application that was tested: to show as text, never to run. */
export class FindingExchangeDto {
  @ApiProperty({
    enum: FindingExchangeKind,
    enumName: 'FindingExchangeKind',
    description:
      'ORIGINAL: the request that an active rule started from, before its attack.',
  })
  kind!: FindingExchangeKind;
  @ApiProperty({
    description: 'The first line and the headers. Their secrets are masked.',
  })
  requestHead!: string;
  @ApiProperty(NULLABLE_TEXT) requestBody!: string | null;
  @ApiProperty({ ...NULLABLE_INTEGER, description: 'Null: nothing answered.' })
  statusCode!: number | null;
  @ApiProperty(NULLABLE_TEXT) responseHead!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description:
      'When it is long: its beginning, and what is around the evidence, the attack and what the attack changed. Null: empty, or not a text.',
  })
  responseBody!: string | null;
  @ApiProperty({
    ...INTEGER,
    description: 'Of the whole body, in characters.',
  })
  responseLength!: number;
  @ApiProperty({ description: 'A part was too long, or is not a text.' })
  truncated!: boolean;
  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Null: an imported report does not tell.',
  })
  sentAt!: string | null;
  @ApiProperty(NULLABLE_INTEGER) durationMs!: number | null;
  @ApiProperty({
    description: 'Of what is kept, computed when it was collected.',
  })
  sha256!: string;
  @ApiProperty({
    description: 'False: what is stored is not what was collected.',
  })
  intact!: boolean;
}

/** An alert that shows something. It proves what ZAP saw, not a vulnerability. */
export class FindingEvidenceDto extends FindingOccurrenceDto {
  @ApiProperty({
    enum: EvidenceCompleteness,
    enumName: 'EvidenceCompleteness',
    description: 'COMPLETE: with an exchange. PARTIAL: only what ZAP wrote.',
  })
  completeness!: EvidenceCompleteness;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'What an active rule sent. Null for a passive one.',
  })
  attack!: string | null;
  @ApiProperty(NULLABLE_TEXT) evidence!: string | null;
  @ApiProperty(NULLABLE_TEXT) details!: string | null;
  @ApiProperty({
    type: [FindingExchangeDto],
    description: 'Kept for some alerts of each scan.',
  })
  exchanges!: FindingExchangeDto[];
}
