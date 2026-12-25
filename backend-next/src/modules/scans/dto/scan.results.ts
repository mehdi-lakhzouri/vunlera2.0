import { ApiProperty } from '@nestjs/swagger';
import { ZapRisk } from '../../zap/dto/zap.enums';
import {
  ScanAlertConfidence,
  ScanResourceSource,
  ScanWarning,
} from './scan.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const ID = { format: 'uuid' } as const;
const INTEGER = { type: 'integer' } as const;
const NULLABLE_INTEGER = { type: 'integer', nullable: true } as const;
const NULLABLE_TEXT = { type: String, nullable: true } as const;

export class ScanAlertCountsDto {
  @ApiProperty(INTEGER) high!: number;
  @ApiProperty(INTEGER) medium!: number;
  @ApiProperty(INTEGER) low!: number;
  @ApiProperty(INTEGER) informational!: number;
}

/** Counts of ZAP while the scan runs, then of what is stored. */
export class ScanSummaryDto {
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Different addresses kept. Null until the end.',
  })
  resources!: number | null;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Requests made through ZAP.',
  })
  messages!: number | null;
  @ApiProperty({
    type: ScanAlertCountsDto,
    nullable: true,
    description: 'By severity. Null: nothing was analysed.',
  })
  alerts!: ScanAlertCountsDto | null;
  @ApiProperty({
    ...NULLABLE_INTEGER,
    description: 'Messages that ZAP has not analysed. Null: unknown.',
  })
  pendingAnalysis!: number | null;
  @ApiProperty({
    description:
      'False: every step ended. It does not prove that the application was fully covered.',
  })
  partial!: boolean;
  @ApiProperty({ enum: ScanWarning, enumName: 'ScanWarning', isArray: true })
  warnings!: ScanWarning[];
}

export class ScanResourceDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty({
    enum: ScanResourceSource,
    enumName: 'ScanResourceSource',
    description: 'The spider that found it first.',
  })
  source!: ScanResourceSource;
  @ApiProperty({ description: 'Its secrets are masked.' }) url!: string;
  @ApiProperty({ ...NULLABLE_TEXT, description: 'Null: found by a browser.' })
  method!: string | null;
  @ApiProperty(NULLABLE_INTEGER) statusCode!: number | null;
}

export class ScanSiteNodeDto {
  @ApiProperty() name!: string;
  @ApiProperty({ description: 'To send back as `parent`.' }) path!: string;
  @ApiProperty({ ...INTEGER, description: 'Under it, itself included.' })
  resources!: number;
  @ApiProperty() hasChildren!: boolean;
}

export class ScanAlertDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(INTEGER) pluginId!: number;
  @ApiProperty({ example: '10038-1', description: 'Of the catalog of rules.' })
  alertRef!: string;
  @ApiProperty() name!: string;
  @ApiProperty({
    enum: ZapRisk,
    enumName: 'ZapRisk',
    description: 'As ZAP gave it.',
  })
  risk!: ZapRisk;
  @ApiProperty({
    enum: ScanAlertConfidence,
    enumName: 'ScanAlertConfidence',
    description: 'As ZAP gave it.',
  })
  confidence!: ScanAlertConfidence;
  @ApiProperty(NULLABLE_INTEGER) cweId!: number | null;
  @ApiProperty(NULLABLE_INTEGER) wascId!: number | null;
  @ApiProperty() url!: string;
  @ApiProperty() method!: string;
  @ApiProperty(NULLABLE_TEXT) param!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'A short extract, whose secrets are masked.',
  })
  evidence!: string | null;
  @ApiProperty(NULLABLE_TEXT) details!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Of the rule. Null: the catalog has no documentation.',
  })
  description!: string | null;
  @ApiProperty(NULLABLE_TEXT) remediation!: string | null;
  @ApiProperty({ type: [String] }) referenceUrls!: string[];
  @ApiProperty(NULLABLE_TEXT) documentationUrl!: string | null;
}
