import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ZapCallbackService } from './zap.enums';

/**
 * Documentation only: the Python service validates these bodies, so they carry no
 * validator. ai-live.e2e-spec.ts compares them with its own schemas.
 */
const API_KEY = {
  minLength: 8,
  maxLength: 200,
  format: 'password',
  writeOnly: true,
  example: 'the-api-key-of-zap',
} as const;

export class PutZapSettingsDto {
  @ApiProperty({
    maxLength: 300,
    example: 'http://192.0.2.10:8080',
    description: 'The ZAP origin. HTTPS is required in production.',
  })
  baseUrl!: string;
  @ApiPropertyOptional({
    ...API_KEY,
    description:
      'Required the first time and with a new address. Encrypted, and never returned.',
  })
  apiKey?: string;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 10,
    default: 5,
  })
  timeoutSeconds?: number;
  @ApiPropertyOptional({ default: true }) enabled?: boolean;
}

/** What is left out stays as it is, so that a service can be chosen again later. */
export class PutZapCallbacksDto {
  @ApiProperty({ enum: ZapCallbackService, enumName: 'ZapCallbackService' })
  service!: ZapCallbackService;
  @ApiPropertyOptional({
    maxLength: 253,
    example: 'zap.example.com',
    description:
      'Where the tested application reaches ZAP: a name or an IP address. PRIVATE needs it.',
  })
  address?: string;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 65535,
    description: 'Of ZAP, open to the application. With address.',
  })
  port?: number;
  @ApiPropertyOptional({
    maxLength: 300,
    example: 'https://oast.example.com',
    description: 'An Interactsh server, in HTTPS. PUBLIC needs it.',
  })
  server?: string;
  @ApiPropertyOptional({
    ...API_KEY,
    example: 'the-token-of-the-server',
    description:
      'Only for a server that wants one. A new server forgets the previous one. Encrypted, and never returned.',
  })
  token?: string;
}

export class InstallZapAddOnsDto {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: 20,
    example: ['oast'],
    description:
      'Identifiers of managed add-ons that have an available version.',
  })
  addOns!: string[];
}

export class ReplaceZapApiKeyDto {
  @ApiProperty({ ...API_KEY, description: 'Encrypted, and never returned.' })
  apiKey!: string;
}
