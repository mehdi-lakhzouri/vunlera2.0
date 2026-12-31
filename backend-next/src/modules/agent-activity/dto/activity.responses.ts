import { ApiProperty } from '@nestjs/swagger';
import { AiProviderType } from '../../ai/dto/ai-settings.enums';
import {
  AgentRunStatus,
  AgentSpanKind,
  AgentTraceStatus,
  AiUsageStatus,
  TraceExportError,
  TraceExportStatus,
} from './activity.enums';

/** Documentation of what the Python service answers: see zap.responses.ts. */
const INTEGER = { type: 'integer' } as const;
const NULLABLE_TEXT = { type: String, nullable: true } as const;
const NULLABLE_DATE = { type: Date, nullable: true } as const;
const ID = { format: 'uuid' } as const;
const RUN_STATUS = {
  enum: AgentRunStatus,
  enumName: 'AgentRunStatus',
} as const;
const STATUS = {
  enum: AgentTraceStatus,
  enumName: 'AgentTraceStatus',
} as const;
const EXPORT_ERROR = {
  enum: TraceExportError,
  enumName: 'TraceExportError',
  nullable: true,
} as const;

export class AgentActivityDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty({ example: 'DOCUMENT_REVIEW' }) workflow!: string;
  @ApiProperty(INTEGER) workflowVersion!: number;
  @ApiProperty(RUN_STATUS) status!: AgentRunStatus;
  @ApiProperty(NULLABLE_TEXT) errorCode!: string | null;
  @ApiProperty({ type: Date }) createdAt!: string;
  @ApiProperty(NULLABLE_DATE) finishedAt!: string | null;
  @ApiProperty({
    ...INTEGER,
    description: 'From a start or an answer to an end or a question.',
  })
  executions!: number;
  @ApiProperty({ ...INTEGER, description: 'Asked to a person.' })
  questions!: number;
  @ApiProperty({
    ...INTEGER,
    description: 'Of the executions: the wait for a person is not in it.',
  })
  durationMs!: number;
  @ApiProperty({
    ...INTEGER,
    description: 'Requests to a provider, with the retries.',
  })
  calls!: number;
  @ApiProperty(INTEGER) totalTokens!: number;
  @ApiProperty() costUsd!: number;
  @ApiProperty({ description: 'Something that happened was not recorded.' })
  incomplete!: boolean;
}

export class AgentCallDto {
  @ApiProperty() model!: string;
  @ApiProperty({ enum: AiProviderType, enumName: 'AiProviderType' })
  provider!: AiProviderType;
  @ApiProperty(INTEGER) attempt!: number;
  @ApiProperty() fallbackUsed!: boolean;
  @ApiProperty({ enum: AiUsageStatus, enumName: 'AiUsageStatus' })
  status!: AiUsageStatus;
  @ApiProperty(NULLABLE_TEXT) errorCode!: string | null;
  @ApiProperty(INTEGER) inputTokens!: number;
  @ApiProperty(INTEGER) outputTokens!: number;
  @ApiProperty() costUsd!: number;
  @ApiProperty({ ...INTEGER, nullable: true }) latencyMs!: number | null;
}

export class AgentSpanDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty({
    ...NULLABLE_TEXT,
    ...ID,
    description: 'Null: the execution itself.',
  })
  parentId!: string | null;
  @ApiProperty({ enum: AgentSpanKind, enumName: 'AgentSpanKind' })
  kind!: AgentSpanKind;
  @ApiProperty() name!: string;
  @ApiProperty(STATUS) status!: AgentTraceStatus;
  @ApiProperty(NULLABLE_TEXT) errorCode!: string | null;
  @ApiProperty({ type: Date }) startedAt!: string;
  @ApiProperty(INTEGER) durationMs!: number;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Versions, sizes, counts and codes. Never a content.',
  })
  details!: Record<string, unknown>;
  @ApiProperty({ description: 'The details had no room for everything.' })
  truncated!: boolean;
  @ApiProperty({ type: [AgentCallDto] }) calls!: AgentCallDto[];
}

export class AgentExecutionDto {
  @ApiProperty({
    ...ID,
    description: 'LangSmith knows the trace under the same one.',
  })
  id!: string;
  @ApiProperty(INTEGER) attempt!: number;
  @ApiProperty({ description: 'As in the logs of both services.' })
  correlationId!: string;
  @ApiProperty(STATUS) status!: AgentTraceStatus;
  @ApiProperty(NULLABLE_TEXT) errorCode!: string | null;
  @ApiProperty({ type: Date }) startedAt!: string;
  @ApiProperty(NULLABLE_DATE) endedAt!: string | null;
  @ApiProperty(INTEGER) droppedSpans!: number;
  @ApiProperty() incomplete!: boolean;
  @ApiProperty({
    enum: TraceExportStatus,
    enumName: 'TraceExportStatus',
    nullable: true,
    description: 'Null: the export was off.',
  })
  exportStatus!: TraceExportStatus | null;
  @ApiProperty(EXPORT_ERROR) exportError!: TraceExportError | null;
  @ApiProperty({ ...NULLABLE_TEXT, description: 'In LangSmith.' })
  exportUrl!: string | null;
  @ApiProperty({ type: [AgentSpanDto] }) spans!: AgentSpanDto[];
}

export class AgentActivityDetailDto {
  @ApiProperty() activity!: AgentActivityDto;
  @ApiProperty({ type: [AgentExecutionDto] }) executions!: AgentExecutionDto[];
}

export class TraceExportDto {
  @ApiProperty() enabled!: boolean;
  @ApiProperty(NULLABLE_TEXT) project!: string | null;
  @ApiProperty({
    enum: ['us', 'eu'],
    enumName: 'LangSmithRegion',
    nullable: true,
  })
  region!: 'us' | 'eu' | null;
  @ApiProperty({
    enum: ['development', 'testing', 'production'],
    enumName: 'AiEnvironment',
  })
  environment!: 'development' | 'testing' | 'production';
  @ApiProperty(INTEGER) waiting!: number;
  @ApiProperty(INTEGER) failed!: number;
  @ApiProperty(NULLABLE_DATE) lastSentAt!: string | null;
  @ApiProperty({
    ...EXPORT_ERROR,
    description: 'Of the last execution that was tried.',
  })
  lastError!: TraceExportError | null;
}

export class AgentTracingDto {
  @ApiProperty(INTEGER) retentionDays!: number;
  @ApiProperty({ description: 'Never the key.' }) langsmith!: TraceExportDto;
}
