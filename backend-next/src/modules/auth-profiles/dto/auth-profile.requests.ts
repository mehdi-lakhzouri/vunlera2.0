import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ApiAuthConfigurations,
  AUTH_CONFIGURATION,
  type AuthConfigurationDto,
  AuthVerificationInput,
} from './auth-profile.configuration';

/**
 * Documentation only: the Python service validates these bodies, so they carry no
 * validator. ai-live.e2e-spec.ts compares them with its own schemas.
 */
const NAME = { minLength: 1, maxLength: 120, example: 'Customer' } as const;
const SECRET = {
  type: String,
  minLength: 1,
  format: 'password',
  writeOnly: true,
} as const;

export class AuthCookieDto {
  @ApiProperty({ minLength: 1, maxLength: 120, example: 'SESSIONID' })
  name!: string;
  @ApiProperty({ ...SECRET, minLength: undefined, maxLength: 4_096 })
  value!: string;
}

export class AuthCredentialsDto {
  @ApiPropertyOptional({
    ...SECRET,
    maxLength: 200,
    description: 'With the password, for every method but MANUAL.',
  })
  username?: string;
  @ApiPropertyOptional({ ...SECRET, maxLength: 500 }) password?: string;
  @ApiPropertyOptional({
    type: [AuthCookieDto],
    minItems: 1,
    maxItems: 20,
    description: 'For MANUAL only.',
  })
  cookies?: AuthCookieDto[];
  @ApiProperty({
    type: Boolean,
    enum: [true],
    description:
      'Must be true: the caller states that this account only exists for tests.',
  })
  dedicatedAccount!: true;
}

@ApiAuthConfigurations()
export class CreateAuthProfileDto {
  @ApiProperty(NAME) name!: string;
  @ApiProperty({
    minLength: 1,
    maxLength: 80,
    example: 'customer',
    description: 'Its role in the application.',
  })
  role!: string;
  @ApiProperty({
    minLength: 1,
    maxLength: 160,
    example: 'Alice, test account',
    description: 'Whose account it is. Visible to those who see the profile.',
  })
  testIdentity!: string;
  @ApiProperty(AUTH_CONFIGURATION) configuration!: AuthConfigurationDto;
  @ApiProperty() verification!: AuthVerificationInput;
  @ApiPropertyOptional({
    description: 'Encrypted, and never returned. Needed before a test.',
  })
  credentials?: AuthCredentialsDto;
}

@ApiAuthConfigurations()
export class UpdateAuthProfileDto {
  @ApiPropertyOptional(NAME) name?: string;
  @ApiPropertyOptional({ minLength: 1, maxLength: 80 }) role?: string;
  @ApiPropertyOptional({ minLength: 1, maxLength: 160 }) testIdentity?: string;
  @ApiPropertyOptional(AUTH_CONFIGURATION) configuration?: AuthConfigurationDto;
  @ApiPropertyOptional() verification?: AuthVerificationInput;
}

export class DuplicateAuthProfileDto {
  @ApiProperty(NAME) name!: string;
}

export class ApproveAuthScriptDto {
  @ApiProperty({
    pattern: '^[0-9a-f]{64}$',
    description: 'Of the script that was read.',
  })
  hash!: string;
}
