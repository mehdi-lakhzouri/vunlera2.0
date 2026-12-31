import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../../common/http/validators';
import { FindingVerdict } from './analysis.enums';

/** As many as a page of the list. */
export const MAX_SELECTED = 100;

export class SelectedFindingsDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    minItems: 1,
    maxItems: MAX_SELECTED,
  })
  @ArrayNotEmpty()
  @ArrayMaxSize(MAX_SELECTED)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  findingIds!: string[];
}

/** The person comes from the session, never from the body. */
export class ReviewAnalysisDto {
  @ApiProperty({
    enum: FindingVerdict,
    enumName: 'FindingVerdict',
    description: 'It may differ from the proposal, which is kept.',
  })
  @IsEnum(FindingVerdict)
  verdict!: FindingVerdict;

  @ApiPropertyOptional({ maxLength: 400, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(400)
  comment?: string | null;
}
