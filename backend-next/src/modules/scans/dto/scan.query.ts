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
import { ZapRisk } from '../../zap/dto/zap.enums';
import {
  ScanAlertConfidence,
  ScanResourceSource,
  ScanStatus,
  ScanType,
} from './scan.enums';

export class ListScansQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: ScanType, enumName: 'ScanType' })
  @IsOptional()
  @IsEnum(ScanType)
  type?: ScanType;

  @ApiPropertyOptional({ enum: ScanStatus, enumName: 'ScanStatus' })
  @IsOptional()
  @IsEnum(ScanStatus)
  status?: ScanStatus;

  @ApiPropertyOptional({
    default: false,
    description: 'Only archived scans.',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  archived: boolean = false;
}

export class ListScanResourcesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the address.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({
    enum: ScanResourceSource,
    enumName: 'ScanResourceSource',
  })
  @IsOptional()
  @IsEnum(ScanResourceSource)
  source?: ScanResourceSource;
}

export class ListScanAlertsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name or of the address.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: ZapRisk, enumName: 'ZapRisk' })
  @IsOptional()
  @IsEnum(ZapRisk)
  risk?: ZapRisk;

  @ApiPropertyOptional({
    enum: ScanAlertConfidence,
    enumName: 'ScanAlertConfidence',
  })
  @IsOptional()
  @IsEnum(ScanAlertConfidence)
  confidence?: ScanAlertConfidence;

  @ApiPropertyOptional({ type: 'integer', description: 'Of the rule.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  pluginId?: number;
}

export class ScanSiteTreeQueryDto {
  @ApiPropertyOptional({
    description: 'The path of a node. Left out: the top of the tree.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(700)
  parent?: string;
}
