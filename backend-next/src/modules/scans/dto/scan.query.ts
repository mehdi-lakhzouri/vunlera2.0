import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import { ToBoolean } from '../../../common/http/validators';
import { ZapRisk } from '../../zap/dto/zap.enums';
import {
  ScanAlertConfidence,
  ScanPreset,
  ScanResourceSource,
  ScanStatus,
  ScanType,
} from './scan.enums';

class ScanFiltersDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name.' })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: ScanType, enumName: 'ScanType' })
  @IsOptional()
  @IsEnum(ScanType)
  type?: ScanType;

  @ApiPropertyOptional({
    default: false,
    description: 'Only archived scans.',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  archived: boolean = false;
}

export class ListScansQueryDto extends ScanFiltersDto {
  @ApiPropertyOptional({ enum: ScanStatus, enumName: 'ScanStatus' })
  @IsOptional()
  @IsEnum(ScanStatus)
  status?: ScanStatus;
}

const SORT_FIELDS = ['createdAt', 'startedAt', 'name'] as const;

export class SearchScansQueryDto extends ScanFiltersDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  targetId?: string;

  @ApiPropertyOptional({ enum: ScanPreset, enumName: 'ScanPreset' })
  @IsOptional()
  @IsEnum(ScanPreset)
  preset?: ScanPreset;

  @ApiPropertyOptional({
    enum: ScanStatus,
    enumName: 'ScanStatus',
    isArray: true,
    description: 'Any of them.',
  })
  @IsOptional()
  // One value of a query string is not an array.
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? [value] : value,
  )
  @IsEnum(ScanStatus, { each: true })
  status?: ScanStatus[];

  @ApiPropertyOptional({
    enum: SORT_FIELDS,
    default: 'createdAt',
    description: 'By startedAt, those that never started come last.',
  })
  @IsOptional()
  @IsIn(SORT_FIELDS)
  sortBy: (typeof SORT_FIELDS)[number] = 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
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
