import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import {
  AiModelType,
  AiProviderType,
  AiThinkingMode,
} from './ai-settings.enums';
import { AiCapabilitiesDto } from './ai-settings.responses';

/**
 * Documentation only: the Python service validates these bodies, so they carry no
 * validator. ai-live.e2e-spec.ts compares them with its own schemas.
 */
const ID = { format: 'uuid' } as const;
const DESCRIPTION = {
  type: String,
  nullable: true,
  maxLength: 500,
} as const;
const TOKENS = { type: 'integer', minimum: 1, maximum: 100_000_000 } as const;
const PRICE = {
  minimum: 0,
  maximum: 10_000,
  description: 'USD per million tokens.',
} as const;
const BUDGET = { minimum: 0, maximum: 1_000_000 } as const;

export class OllamaAddressDto {
  @ApiPropertyOptional({
    minLength: 1,
    maxLength: 480,
    example: 'http://127.0.0.1',
  })
  address?: string;

  @ApiProperty({ type: 'integer', minimum: 1, maximum: 65535, example: 11434 })
  port!: number;
}

export class CreateOllamaDto extends OllamaAddressDto {
  @ApiProperty({ minLength: 1, maxLength: 80 }) name!: string;
  @ApiProperty({
    pattern: String.raw`^[\w][\w.:/@-]{0,159}$`,
    example: 'qwen3.5:4b',
  })
  modelIdentifier!: string;
  @ApiProperty(TOKENS) contextWindow!: number;
  @ApiProperty(TOKENS) maxOutputTokens!: number;
}

export class CreateAiProviderDto {
  @ApiProperty({ minLength: 1, maxLength: 80 }) name!: string;
  @ApiProperty({ enum: AiProviderType, enumName: 'AiProviderType' })
  providerType!: AiProviderType;
  @ApiProperty({
    minLength: 8,
    maxLength: 500,
    format: 'password',
    writeOnly: true,
    description: 'Encrypted, and never returned.',
  })
  apiKey!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 500,
    description:
      "HTTPS or local HTTP in development. Null: the provider's own address.",
  })
  baseUrl?: string | null;
  @ApiPropertyOptional({ default: true }) enabled?: boolean;
}

/** A new baseUrl needs the apiKey again. */
export class UpdateAiProviderDto extends PartialType(
  OmitType(CreateAiProviderDto, ['providerType', 'enabled']),
) {
  // Without the default of a creation: left out, it does not change.
  @ApiPropertyOptional() enabled?: boolean;
}

export class TestAiProviderDto {
  @ApiProperty({ ...ID, description: 'The model that answers the test.' })
  modelId!: string;
}

/** One that is left out is false. */
export class AiCapabilitiesInput extends PartialType(AiCapabilitiesDto) {}

class AiModelSettings {
  @ApiPropertyOptional(DESCRIPTION) description?: string | null;
  @ApiPropertyOptional(TOKENS) contextWindow?: number;
  @ApiPropertyOptional(TOKENS) maxOutputTokens?: number;
  @ApiPropertyOptional({ type: AiCapabilitiesInput })
  capabilities?: AiCapabilitiesInput;
  @ApiPropertyOptional(PRICE) inputCostPerMillion?: number;
  @ApiPropertyOptional(PRICE) outputCostPerMillion?: number;
}

/** Limits, prices and capabilities left out are filled in for well-known models. */
export class CreateAiModelDto extends AiModelSettings {
  @ApiProperty(ID) providerId!: string;
  @ApiProperty({
    pattern: String.raw`^[\w][\w.:/@-]{0,159}$`,
    example: 'gpt-5-mini',
  })
  modelIdentifier!: string;
  @ApiProperty({ minLength: 1, maxLength: 120 }) displayName!: string;
  @ApiPropertyOptional({
    enum: AiModelType,
    enumName: 'AiModelType',
    default: AiModelType.CHAT,
  })
  modelType?: AiModelType;
  @ApiPropertyOptional({ default: true }) enabled?: boolean;
}

export class UpdateAiModelDto extends AiModelSettings {
  @ApiPropertyOptional({ minLength: 1, maxLength: 120 }) displayName?: string;
  @ApiPropertyOptional() enabled?: boolean;
}

/** Replaces every setting: one that is left out gets its default value. */
export class PutAiProfileDto {
  @ApiProperty({
    type: 'integer',
    minimum: 0,
    description: 'The version that was read; 0 for a new profile.',
  })
  version!: number;
  @ApiPropertyOptional(DESCRIPTION) description?: string | null;
  @ApiProperty(ID) primaryModelId!: string;
  @ApiPropertyOptional({ ...ID, type: String, nullable: true })
  fallbackModelId?: string | null;
  @ApiPropertyOptional({
    type: Number,
    nullable: true,
    minimum: 0,
    maximum: 2,
  })
  temperature?: number | null;
  @ApiPropertyOptional({
    type: 'integer',
    nullable: true,
    minimum: 1,
    description: 'Required, except for EMBEDDING.',
  })
  maxOutputTokens?: number | null;
  @ApiPropertyOptional({
    enum: AiThinkingMode,
    enumName: 'AiThinkingMode',
    default: AiThinkingMode.DEFAULT,
    description:
      'DEFAULT leaves it to the provider. ENABLED asks for a medium effort.' +
      ' Refused for EMBEDDING, and when a model of the profile cannot follow it.',
  })
  thinkingMode?: AiThinkingMode;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 300,
    default: 60,
  })
  timeoutSeconds?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0, maximum: 5, default: 2 })
  maxRetries?: number;
  @ApiPropertyOptional({ default: true }) enabled?: boolean;
}

export class UpdateAiPolicyDto {
  @ApiPropertyOptional(DESCRIPTION) description?: string | null;
  @ApiPropertyOptional(BUDGET) dailyBudgetUsd?: number;
  @ApiPropertyOptional(BUDGET) monthlyBudgetUsd?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10_000_000 })
  maxTokensPerRequest?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 10_000 })
  maxRequestsPerMinute?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 1_000 })
  maxConcurrentRequests?: number;
  @ApiPropertyOptional() fallbackEnabled?: boolean;
  @ApiPropertyOptional() sensitiveDataRedaction?: boolean;
  @ApiPropertyOptional({ description: 'False stops every LLM call.' })
  enabled?: boolean;
}
