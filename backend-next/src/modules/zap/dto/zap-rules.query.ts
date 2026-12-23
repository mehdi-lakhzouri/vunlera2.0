import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import { ToBoolean } from '../../../common/http/validators';
import { ZapRisk, ZapRuleType } from './zap.enums';

export class ListZapRulesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Part of a name or of an alert reference.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ enum: ZapRuleType, enumName: 'ZapRuleType' })
  @IsOptional()
  @IsEnum(ZapRuleType)
  type?: ZapRuleType;

  @ApiPropertyOptional({ enum: ZapRisk, enumName: 'ZapRisk' })
  @IsOptional()
  @IsEnum(ZapRisk)
  risk?: ZapRisk;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 100_000,
    example: 79,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000)
  cwe?: number;

  @ApiPropertyOptional({
    example: 'ascanrules',
    description: 'Exact identifier of the add-on.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  addOn?: string;

  @ApiPropertyOptional({
    description: 'Whether ZAP had the rule at the last synchronization.',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  available?: boolean;
}
