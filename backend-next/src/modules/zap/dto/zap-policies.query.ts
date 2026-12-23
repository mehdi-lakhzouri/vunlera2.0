import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import { ToBoolean } from '../../../common/http/validators';
import { ZapPolicySource, ZapPolicyStatus, ZapRisk } from './zap.enums';

export class ListZapPoliciesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Part of the name or of the description.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ enum: ZapPolicySource, enumName: 'ZapPolicySource' })
  @IsOptional()
  @IsEnum(ZapPolicySource)
  source?: ZapPolicySource;

  @ApiPropertyOptional({ enum: ZapPolicyStatus, enumName: 'ZapPolicyStatus' })
  @IsOptional()
  @IsEnum(ZapPolicyStatus)
  status?: ZapPolicyStatus;
}

export class ListZapPolicyRulesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name or of the pluginId.' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ description: 'Whether the policy runs the rule.' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({
    description: 'Whether ZAP has the rule, says the catalog of rules.',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  available?: boolean;

  @ApiPropertyOptional({
    enum: ZapRisk,
    enumName: 'ZapRisk',
    description: 'Of one of its alerts, at least.',
  })
  @IsOptional()
  @IsEnum(ZapRisk)
  risk?: ZapRisk;
}
