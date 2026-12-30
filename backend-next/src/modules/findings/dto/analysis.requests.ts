import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../../common/http/validators';
import { FindingVerdict } from './analysis.enums';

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
