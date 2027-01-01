import {
  ApiProperty,
  ApiPropertyOptional,
  IntersectionType,
  OmitType,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { ApiFormat, ScanPreset, ScanType } from './scan.enums';
import { ScanSettingsInput } from './scan.settings';

/** Documentation only: see auth-profile.requests.ts. */
const REFERENCE = { type: String, format: 'uuid', nullable: true } as const;

export class AutoAnalysisDto {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: 500,
    nullable: true,
    description: 'The most serious first. Null: all of them.',
  })
  maxFindings!: number | null;
}

export class ApiImportDto {
  @ApiProperty({ enum: ApiFormat, enumName: 'ApiFormat' })
  format!: ApiFormat;
  @ApiProperty({
    type: String,
    maxLength: 500,
    nullable: true,
    description:
      'Of the description, or of the API itself for GRAPHQL. Inside the scope. Either this or a file.',
  })
  address!: string | null;
  @ApiProperty({
    ...REFERENCE,
    description: 'A file sent to `api-descriptions`. Not for GRAPHQL.',
  })
  descriptionId!: string | null;
  @ApiProperty({
    default: false,
    description:
      'Also call what may change data. GRAPHQL and SOAP need it: they do not tell a read from a write.',
  })
  allowWrites!: boolean;
}

export class ApiImportInput extends IntersectionType(
  PickType(ApiImportDto, ['format']),
  PartialType(OmitType(ApiImportDto, ['format'])),
) {}

export class CreateScanDto {
  @ApiProperty({ minLength: 1, maxLength: 120, example: 'Weekly check' })
  name!: string;
  @ApiProperty({
    enum: ScanType,
    enumName: 'ScanType',
    description: 'ACTIVE and FULL attack: they need a policy.',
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
    description:
      'Of the same target, for a scan of any type that runs signed in. Null: anonymous.',
  })
  authProfileId?: string | null;
  @ApiPropertyOptional({
    type: ApiImportInput,
    nullable: true,
    description:
      'An API that ZAP calls before it analyses or attacks. Null: only what the spiders find.',
  })
  apiImport?: ApiImportInput | null;
  @ApiPropertyOptional({
    type: AutoAnalysisDto,
    nullable: true,
    description:
      'What the Validation Agent analyses once the scan is COMPLETED, for the person who started it. Not for DISCOVERY. Null: nothing.',
  })
  autoAnalysis?: AutoAnalysisDto | null;
}

export class PreviewScanDto extends OmitType(CreateScanDto, ['name']) {}

/** `customization` is replaced whole, and forgotten with another preset than CUSTOM. */
export class UpdateScanDto extends PartialType(CreateScanDto) {}

export class AddApiDescriptionDto {
  @ApiProperty({
    enum: [ApiFormat.OPENAPI, ApiFormat.SOAP],
    description: 'GRAPHQL has no file: it needs the address of the API.',
  })
  format!: 'OPENAPI' | 'SOAP';
  @ApiProperty({
    type: String,
    format: 'binary',
    description: 'JSON or YAML, or a WSDL for SOAP. At most 5 MB.',
  })
  file!: string;
}

export class ImportScanDto {
  @ApiProperty({ minLength: 1, maxLength: 120, example: 'Nightly build' })
  name!: string;
  @ApiProperty({
    type: String,
    format: 'binary',
    description: 'The report "Traditional JSON" of ZAP. At most 10 MB.',
  })
  report!: string;
}
