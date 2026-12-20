import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PASSWORD_MAX_LENGTH } from '../../../core/auth/auth.constants';

export class ReauthenticateDto {
  @ApiPropertyOptional({
    format: 'password',
    description: 'Required without a code.',
  })
  @ValidateIf(
    ({ password, code }: ReauthenticateDto) => password != null || code == null,
  )
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password?: string;

  @ApiPropertyOptional({
    example: '123456',
    description:
      'From the authenticator app, in place of the password when the account has one.',
  })
  @IsOptional()
  @Matches(/^\d{6}$/, { message: 'code must have 6 digits' })
  code?: string;
}

export class ReauthenticatedDto {
  @ApiProperty({ description: 'Critical actions are possible until then.' })
  freshUntil!: Date;
}

class PasskeyDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
  @ApiProperty({ type: Date, nullable: true }) createdAt!: Date | null;
}

export class AccountSecurityDto {
  @ApiProperty() mfaRequired!: boolean;
  @ApiProperty({ description: 'An authenticator app is set up.' })
  totpEnabled!: boolean;
  @ApiProperty({ type: Number, nullable: true })
  recoveryCodesLeft!: number | null;
  @ApiProperty({ type: [PasskeyDto] }) passkeys!: PasskeyDto[];
  @ApiProperty({ description: 'Critical actions are possible until then.' })
  freshUntil!: Date;
}
