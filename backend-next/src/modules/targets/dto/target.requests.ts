import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import { MayBeOmitted, ToBoolean, Trim } from '../../../common/http/validators';
import { TargetEnvironment } from '../../../generated/prisma/enums';
import type { Scope } from '../scope';
import { TargetScopeStatus, TargetStatus } from './target.enums';

const MAX_ORIGINS = 50;
const MAX_PATHS = 200;

export class TargetScopeInput implements Scope {
  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: MAX_ORIGINS,
    example: ['https://shop.example.com'],
    description: 'Must contain the origin of baseUrl. No wildcards.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_ORIGINS)
  @IsString({ each: true })
  @MaxLength(300, { each: true })
  allowedOrigins!: string[];

  @ApiProperty({
    type: [String],
    minItems: 1,
    maxItems: MAX_PATHS,
    example: ['/'],
    description:
      'Prefixes by whole segments: /api covers /api/users, not /apiary.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_PATHS)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  includePaths!: string[];

  @ApiProperty({
    type: [String],
    maxItems: MAX_PATHS,
    example: ['/logout', '/admin/delete'],
    description: 'Prefixes too. An exclusion wins over an inclusion.',
  })
  @IsArray()
  @ArrayMaxSize(MAX_PATHS)
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  excludePaths!: string[];
}

export class CreateTargetDto {
  @ApiProperty({ maxLength: 150, example: 'Online shop' })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiPropertyOptional({ maxLength: 5000, nullable: true, type: String })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(5000)
  description?: string | null;

  @ApiProperty({
    maxLength: 2048,
    example: 'https://shop.example.com',
    description:
      'http or https, without credentials, query or fragment. Never called by this API.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(2048)
  baseUrl!: string;

  @ApiProperty({ enum: TargetEnvironment, enumName: 'TargetEnvironment' })
  @IsEnum(TargetEnvironment)
  environment!: TargetEnvironment;

  @ApiPropertyOptional({
    type: TargetScopeInput,
    description: 'Replaces the whole scope. Defaults to baseUrl and below.',
  })
  @MayBeOmitted()
  @IsObject()
  @ValidateNested()
  @Type(() => TargetScopeInput)
  scope?: TargetScopeInput;
}

export class UpdateTargetDto extends PartialType(CreateTargetDto, {
  skipNullProperties: false,
}) {}

export class ApproveScopeDto {
  @ApiProperty({
    minimum: 1,
    example: 1,
    description: 'The revision that was reviewed.',
  })
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  scopeRevision!: number;
}

const SORT_FIELDS = ['createdAt', 'updatedAt', 'name', 'baseUrl'] as const;

export class ListTargetsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name or address.' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({
    enum: TargetEnvironment,
    enumName: 'TargetEnvironment',
  })
  @IsOptional()
  @IsEnum(TargetEnvironment)
  environment?: TargetEnvironment;

  @ApiPropertyOptional({ enum: TargetStatus, enumName: 'TargetStatus' })
  @IsOptional()
  @IsEnum(TargetStatus)
  status?: TargetStatus;

  @ApiPropertyOptional({
    enum: TargetScopeStatus,
    enumName: 'TargetScopeStatus',
  })
  @IsOptional()
  @IsEnum(TargetScopeStatus)
  scopeStatus?: TargetScopeStatus;

  @ApiPropertyOptional({
    default: false,
    description: 'Only deleted targets. ADMIN only.',
  })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  deleted: boolean = false;

  @ApiPropertyOptional({ enum: SORT_FIELDS, default: 'createdAt' })
  @IsOptional()
  @IsIn(SORT_FIELDS)
  sortBy: (typeof SORT_FIELDS)[number] = 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}
