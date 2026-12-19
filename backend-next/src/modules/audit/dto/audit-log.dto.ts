import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsDate,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import type { Prisma } from '../../../generated/prisma/client';
import { AuditOutcome, GlobalRole } from '../../../generated/prisma/enums';
import {
  AuditAction,
  AUDIT_RESOURCES,
  type AuditResource,
} from '../audit.constants';

export class ListAuditLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: AuditAction,
    enumName: 'AuditAction',
    isArray: true,
    description: 'Repeat the parameter for several actions.',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => [value].flat())
  @ArrayMaxSize(50)
  @IsEnum(AuditAction, { each: true })
  action?: AuditAction[];

  @ApiPropertyOptional({ enum: AuditOutcome, enumName: 'AuditOutcome' })
  @IsOptional()
  @IsEnum(AuditOutcome)
  outcome?: AuditOutcome;

  @ApiPropertyOptional({ enum: AUDIT_RESOURCES, enumName: 'AuditResource' })
  @IsOptional()
  @IsIn(AUDIT_RESOURCES)
  resourceType?: AuditResource;

  @ApiPropertyOptional({
    description: 'History of one resource: its UUID, or a role for a policy.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  resourceId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'History of one user: what they did and what was done to them.',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  actorId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  targetUserId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiPropertyOptional({ description: 'meta.requestId of a response.' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  requestId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  correlationId?: string;

  @ApiPropertyOptional({ type: Date, description: 'Included.' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  from?: Date;

  @ApiPropertyOptional({ type: Date, description: 'Excluded.' })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}

export const AUDIT_LOG_VIEW = {
  id: true,
  action: true,
  outcome: true,
  resourceType: true,
  resourceId: true,
  actorId: true,
  actorEmail: true,
  actorRole: true,
  targetUserId: true,
  projectId: true,
  ipAddress: true,
  userAgent: true,
  requestId: true,
  correlationId: true,
  metadata: true,
  createdAt: true,
} satisfies Prisma.AuditLogSelect;

/** Identifiers may belong to users and projects that no longer exist. */
export class AuditLogDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: AuditAction, enumName: 'AuditAction' }) action!: string;
  @ApiProperty({ enum: AuditOutcome, enumName: 'AuditOutcome' })
  outcome!: AuditOutcome;
  @ApiProperty({ enum: AUDIT_RESOURCES, enumName: 'AuditResource' })
  resourceType!: string;
  @ApiProperty({ type: String, nullable: true }) resourceId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  actorId!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Address and role of the actor when it happened.',
  })
  actorEmail!: string | null;
  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole', nullable: true })
  actorRole!: GlobalRole | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  targetUserId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  projectId!: string | null;
  @ApiProperty({ type: String, nullable: true }) ipAddress!: string | null;
  @ApiProperty({ type: String, nullable: true }) userAgent!: string | null;
  @ApiProperty({ type: String, nullable: true }) requestId!: string | null;
  @ApiProperty({ type: String, nullable: true }) correlationId!: string | null;
  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    nullable: true,
    example: { changes: { role: { from: 'VIEWER', to: 'PENTESTER' } } },
  })
  metadata!: Prisma.JsonValue;
  @ApiProperty() createdAt!: Date;
}
