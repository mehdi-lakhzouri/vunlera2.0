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
import { ScanStatus, ScanType } from './scan.enums';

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
