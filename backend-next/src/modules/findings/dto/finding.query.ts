import { applyDecorators } from '@nestjs/common';
import { ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsDate,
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
import { ScanAlertConfidence } from '../../scans/dto/scan.enums';
import { ZapRisk } from '../../zap/dto/zap.enums';
import { AnalysisState, FindingVerdict } from './analysis.enums';
import { MAX_SELECTED } from './analysis.requests';
import {
  EvidenceAvailability,
  FindingSource,
  FindingTracking,
} from './finding.enums';

const Id = (description: string) =>
  applyDecorators(
    ApiPropertyOptional({ format: 'uuid', description }),
    IsOptional(),
    IsUUID(),
  );

const Moment = () =>
  applyDecorators(
    ApiPropertyOptional({ type: Date, description: 'Included.' }),
    IsOptional(),
    Type(() => Date),
    IsDate(),
  );

const AnyOf = (values: Record<string, string>, enumName: string) =>
  applyDecorators(
    ApiPropertyOptional({
      enum: values,
      enumName,
      isArray: true,
      description: 'Any of them.',
    }),
    IsOptional(),
    // One value of a query string is not an array.
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? [value] : value,
    ),
    IsEnum(values, { each: true }),
  );

const SORT_FIELDS = ['severity', 'title', 'firstSeenAt', 'lastSeenAt'] as const;

/** For the statistics too, so that they count what a list shows. */
export class FindingFiltersDto {
  @Id('Of this project.')
  projectId?: string;

  @Id('Of this target.')
  targetId?: string;

  @Id('Seen by this scan.')
  scanId?: string;

  @ApiPropertyOptional({
    description: 'Part of the title, of the address or of the parameter.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @ApiPropertyOptional({ enum: FindingSource, enumName: 'FindingSource' })
  @IsOptional()
  @IsEnum(FindingSource)
  source?: FindingSource;

  @AnyOf(ZapRisk, 'ZapRisk')
  severity?: ZapRisk[];

  @AnyOf(ScanAlertConfidence, 'ScanAlertConfidence')
  confidence?: ScanAlertConfidence[];

  @ApiPropertyOptional({ type: 'integer', minimum: 1, example: 79 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2_147_483_647)
  cweId?: number;

  @ApiPropertyOptional({ enum: FindingTracking, enumName: 'FindingTracking' })
  @IsOptional()
  @IsEnum(FindingTracking)
  tracking?: FindingTracking;

  @ApiPropertyOptional({
    enum: EvidenceAvailability,
    enumName: 'EvidenceAvailability',
    description:
      'The best of its alerts, whatever the scan. NONE does not mean a false positive.',
  })
  @IsOptional()
  @IsEnum(EvidenceAvailability)
  evidence?: EvidenceAvailability;

  @ApiPropertyOptional({
    enum: FindingVerdict,
    enumName: 'FindingVerdict',
    description: 'What the agent proposed last. Nobody confirmed it.',
  })
  @IsOptional()
  @IsEnum(FindingVerdict)
  aiVerdict?: FindingVerdict;

  @ApiPropertyOptional({ enum: AnalysisState, enumName: 'AnalysisState' })
  @IsOptional()
  @IsEnum(AnalysisState)
  analysisState?: AnalysisState;

  @Moment() firstSeenFrom?: Date;
  @Moment() firstSeenTo?: Date;
  @Moment() lastSeenFrom?: Date;
  @Moment() lastSeenTo?: Date;
}

export class ListFindingsQueryDto extends IntersectionType(
  FindingFiltersDto,
  PaginationQueryDto,
) {
  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: MAX_SELECTED,
    description: 'Only these findings.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? [value] : value,
  )
  @ArrayMaxSize(MAX_SELECTED)
  @IsUUID(undefined, { each: true })
  ids?: string[];

  @ApiPropertyOptional({ enum: SORT_FIELDS, default: 'severity' })
  @IsOptional()
  @IsIn(SORT_FIELDS)
  sortBy: (typeof SORT_FIELDS)[number] = 'severity';

  @ApiPropertyOptional({
    enum: ['asc', 'desc'],
    default: 'desc',
    description: 'By severity, desc starts with the most serious.',
  })
  @IsOptional()
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}

export class ListEvidenceQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 20,
    default: 5,
    description: 'Each may hold two requests and their answers.',
  })
  @Max(20)
  override limit: number = 5;

  @Id('Collected by this scan.')
  scanId?: string;

  @Id('Of this occurrence.')
  alertId?: string;
}
