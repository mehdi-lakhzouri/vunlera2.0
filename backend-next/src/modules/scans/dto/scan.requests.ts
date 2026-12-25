import {
  ApiProperty,
  ApiPropertyOptional,
  OmitType,
  PartialType,
} from '@nestjs/swagger';
import { ScanPreset, ScanType } from './scan.enums';
import { ScanSettingsInput } from './scan.settings';

/** Documentation only: see auth-profile.requests.ts. */
const REFERENCE = { type: String, format: 'uuid', nullable: true } as const;

export class CreateScanDto {
  @ApiProperty({ minLength: 1, maxLength: 120, example: 'Weekly check' })
  name!: string;
  @ApiProperty({
    enum: ScanType,
    enumName: 'ScanType',
    description: 'ACTIVE and FULL can be saved, but not validated yet.',
  })
  type!: ScanType;
  @ApiPropertyOptional({
    enum: ScanPreset,
    enumName: 'ScanPreset',
    default: ScanPreset.BALANCED,
  })
  preset?: ScanPreset;
  @ApiPropertyOptional({
    type: ScanSettingsInput,
    nullable: true,
    description: 'For CUSTOM only. What is left out is as in BALANCED.',
  })
  customization?: ScanSettingsInput | null;
  @ApiPropertyOptional({
    ...REFERENCE,
    description: 'Of the catalog of policies. For ACTIVE and FULL only.',
  })
  policyId?: string | null;
  @ApiPropertyOptional({
    ...REFERENCE,
    description: 'Of the same target. Null: anonymous.',
  })
  authProfileId?: string | null;
}

export class PreviewScanDto extends OmitType(CreateScanDto, ['name']) {}

/** `customization` is replaced whole, and forgotten with another preset than CUSTOM. */
export class UpdateScanDto extends PartialType(CreateScanDto) {}
