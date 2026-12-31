import { ApiProperty } from '@nestjs/swagger';
import {
  AiCallError,
  AiModelType,
  AiProfileName,
  AiProviderStatus,
  AiProviderType,
  AiThinkingMode,
} from './ai-settings.enums';

/**
 * Documentation of what the Python service answers, forwarded unchanged. The test
 * ai-live.e2e-spec.ts fails when one of these classes no longer matches it.
 */
const ID = { format: 'uuid' } as const;
const INTEGER = { type: 'integer' } as const;
const NULLABLE_TEXT = { type: String, nullable: true } as const;

export class OllamaModelDto {
  @ApiProperty() identifier!: string;
  @ApiProperty({ ...INTEGER, nullable: true }) contextWindow!: number | null;
}

export class OllamaDiscoveryDto {
  @ApiProperty({ type: [OllamaModelDto] }) models!: OllamaModelDto[];
}

export class OllamaConnectionDto {
  @ApiProperty(ID) providerId!: string;
  @ApiProperty(ID) modelId!: string;
}

export class AiProviderDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: AiProviderType, enumName: 'AiProviderType' })
  providerType!: AiProviderType;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: "Null: the provider's own address.",
  })
  baseUrl!: string | null;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ enum: AiProviderStatus, enumName: 'AiProviderStatus' })
  status!: AiProviderStatus;
  @ApiProperty({ type: Date, nullable: true }) lastTestedAt!: string | null;
  @ApiProperty({
    ...NULLABLE_TEXT,
    description: 'Code of the last failed test, see AiCallError.',
  })
  lastError!: string | null;
  @ApiProperty({ ...NULLABLE_TEXT, ...ID }) createdBy!: string | null;
  @ApiProperty({ ...NULLABLE_TEXT, ...ID }) updatedBy!: string | null;
  @ApiProperty({ type: Date }) createdAt!: string;
  @ApiProperty({ type: Date }) updatedAt!: string;
}

export class AiProviderTestDto {
  @ApiProperty() connected!: boolean;
  @ApiProperty({ ...INTEGER, nullable: true }) latencyMs!: number | null;
  @ApiProperty({
    enum: AiCallError,
    enumName: 'AiCallError',
    nullable: true,
  })
  errorCode!: AiCallError | null;
  @ApiProperty({ ...NULLABLE_TEXT, description: 'Can be shown to the user.' })
  message!: string | null;
}

export class AiCapabilitiesDto {
  @ApiProperty() structuredOutputs!: boolean;
  @ApiProperty() toolCalling!: boolean;
  @ApiProperty() vision!: boolean;
  @ApiProperty() reasoning!: boolean;
}

export class AiModelDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty(ID) providerId!: string;
  @ApiProperty({ example: 'gpt-5-mini' }) modelIdentifier!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty(NULLABLE_TEXT) description!: string | null;
  @ApiProperty({ enum: AiModelType, enumName: 'AiModelType' })
  modelType!: AiModelType;
  @ApiProperty({ ...INTEGER, description: 'In tokens.' })
  contextWindow!: number;
  @ApiProperty({
    ...INTEGER,
    nullable: true,
    description: 'Null for an embedding model.',
  })
  maxOutputTokens!: number | null;
  @ApiProperty({ type: AiCapabilitiesDto }) capabilities!: AiCapabilitiesDto;
  @ApiProperty({ description: 'USD per million tokens.' })
  inputCostPerMillion!: number;
  @ApiProperty({ description: 'USD per million tokens.' })
  outputCostPerMillion!: number;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: Date }) createdAt!: string;
  @ApiProperty({ type: Date }) updatedAt!: string;
}

export class AiProfileDto {
  @ApiProperty(ID) id!: string;
  @ApiProperty({ enum: AiProfileName, enumName: 'AiProfileName' })
  name!: AiProfileName;
  @ApiProperty(NULLABLE_TEXT) description!: string | null;
  @ApiProperty(ID) primaryModelId!: string;
  @ApiProperty({ ...NULLABLE_TEXT, ...ID }) fallbackModelId!: string | null;
  @ApiProperty({ type: Number, nullable: true }) temperature!: number | null;
  @ApiProperty({
    ...INTEGER,
    nullable: true,
    description: 'Null for EMBEDDING.',
  })
  maxOutputTokens!: number | null;
  @ApiProperty({ enum: AiThinkingMode, enumName: 'AiThinkingMode' })
  thinkingMode!: AiThinkingMode;
  @ApiProperty(INTEGER) timeoutSeconds!: number;
  @ApiProperty(INTEGER) maxRetries!: number;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ ...INTEGER, description: 'Send it back with a change.' })
  version!: number;
  @ApiProperty({ type: Date }) createdAt!: string;
  @ApiProperty({ type: Date }) updatedAt!: string;
}

export class AiPolicyDto {
  @ApiProperty({ example: 'global' }) name!: string;
  @ApiProperty(NULLABLE_TEXT) description!: string | null;
  @ApiProperty() dailyBudgetUsd!: number;
  @ApiProperty() monthlyBudgetUsd!: number;
  @ApiProperty(INTEGER) maxTokensPerRequest!: number;
  @ApiProperty(INTEGER) maxRequestsPerMinute!: number;
  @ApiProperty(INTEGER) maxConcurrentRequests!: number;
  @ApiProperty() fallbackEnabled!: boolean;
  @ApiProperty({
    description: 'Hides secrets and e-mail addresses from the providers.',
  })
  sensitiveDataRedaction!: boolean;
  @ApiProperty({ description: 'False stops every LLM call.' })
  enabled!: boolean;
  @ApiProperty({ type: Date }) updatedAt!: string;
}

export class AiUsageTotalsDto {
  @ApiProperty(INTEGER) attempts!: number;
  @ApiProperty(INTEGER) failures!: number;
  @ApiProperty(INTEGER) inputTokens!: number;
  @ApiProperty(INTEGER) outputTokens!: number;
  @ApiProperty({ description: 'An estimate.' }) costUsd!: number;
  @ApiProperty({
    ...INTEGER,
    nullable: true,
    description: 'Of the successful attempts.',
  })
  averageLatencyMs!: number | null;
}

export class AiModelUsageDto extends AiUsageTotalsDto {
  @ApiProperty(ID) modelId!: string;
}

export class AiDayUsageDto extends AiUsageTotalsDto {
  @ApiProperty({ format: 'date', example: '2026-12-20' }) day!: string;
}

export class AiErrorCountDto {
  @ApiProperty({ description: 'See AiCallError.' }) errorCode!: string;
  @ApiProperty(INTEGER) count!: number;
}

export class AiUsageDto {
  @ApiProperty({ type: Date }) since!: string;
  @ApiProperty() spentTodayUsd!: number;
  @ApiProperty() spentThisMonthUsd!: number;
  @ApiProperty({ type: AiUsageTotalsDto }) totals!: AiUsageTotalsDto;
  @ApiProperty({ type: [AiModelUsageDto] }) byModel!: AiModelUsageDto[];
  @ApiProperty({ type: [AiDayUsageDto] }) byDay!: AiDayUsageDto[];
  @ApiProperty({ type: [AiErrorCountDto] }) errors!: AiErrorCountDto[];
}
