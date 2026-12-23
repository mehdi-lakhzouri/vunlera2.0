import { ApiProperty } from '@nestjs/swagger';
import { USER_REF, UserRef } from '../../../common/http/user-ref';
import type { Prisma } from '../../../generated/prisma/client';
import { TargetEnvironment } from '../../../generated/prisma/enums';
import type { Scope } from '../scope';
import { TargetScopeStatus, TargetStatus } from './target.enums';

export const TARGET_SUMMARY = {
  id: true,
  projectId: true,
  name: true,
  baseUrl: true,
  environment: true,
  scopeRevision: true,
  scopeApprovedAt: true,
  archivedAt: true,
  createdAt: true,
  updatedAt: true,
  deletedAt: true,
} satisfies Prisma.TargetSelect;

export const TARGET_DETAIL = {
  ...TARGET_SUMMARY,
  description: true,
  allowedOrigins: true,
  includePaths: true,
  excludePaths: true,
  scopeApprovedBy: { select: USER_REF },
  createdBy: { select: USER_REF },
  updatedBy: { select: USER_REF },
} satisfies Prisma.TargetSelect;

type SummaryRow = Prisma.TargetGetPayload<{ select: typeof TARGET_SUMMARY }>;
type DetailRow = Prisma.TargetGetPayload<{ select: typeof TARGET_DETAIL }>;

export class TargetSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) projectId!: string;
  @ApiProperty({ example: 'Online shop' }) name!: string;
  @ApiProperty({
    example: 'https://shop.example.com',
    description: 'Normalised: lower-case host, no default port or final slash.',
  })
  baseUrl!: string;
  @ApiProperty({ enum: TargetEnvironment, enumName: 'TargetEnvironment' })
  environment!: TargetEnvironment;
  @ApiProperty({ enum: TargetStatus, enumName: 'TargetStatus' })
  status!: TargetStatus;
  @ApiProperty({
    example: 1,
    description:
      'Grows when the address, the environment or the scope changes.',
  })
  scopeRevision!: number;
  @ApiProperty({ enum: TargetScopeStatus, enumName: 'TargetScopeStatus' })
  scopeStatus!: TargetScopeStatus;
  @ApiProperty({ type: Date, nullable: true }) scopeApprovedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) archivedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: Date, nullable: true }) deletedAt!: Date | null;
}

export class TargetScopeDto implements Scope {
  @ApiProperty({ type: [String], example: ['https://shop.example.com'] })
  allowedOrigins!: string[];
  @ApiProperty({ type: [String], example: ['/'] }) includePaths!: string[];
  @ApiProperty({ type: [String], example: ['/logout'] })
  excludePaths!: string[];
}

export class TargetDto extends TargetSummaryDto {
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: TargetScopeDto }) scope!: TargetScopeDto;
  @ApiProperty({ type: UserRef, nullable: true })
  scopeApprovedBy!: UserRef | null;
  @ApiProperty({ type: UserRef, nullable: true }) createdBy!: UserRef | null;
  @ApiProperty({ type: UserRef, nullable: true }) updatedBy!: UserRef | null;
}

export const toTargetSummary = (row: SummaryRow): TargetSummaryDto => ({
  ...row,
  status: row.archivedAt ? TargetStatus.ARCHIVED : TargetStatus.ACTIVE,
  scopeStatus: row.scopeApprovedAt
    ? TargetScopeStatus.APPROVED
    : TargetScopeStatus.PENDING_APPROVAL,
});

export const toTargetDto = ({
  description,
  allowedOrigins,
  includePaths,
  excludePaths,
  scopeApprovedBy,
  createdBy,
  updatedBy,
  ...summary
}: DetailRow): TargetDto => ({
  ...toTargetSummary(summary),
  description,
  scope: { allowedOrigins, includePaths, excludePaths },
  scopeApprovedBy,
  createdBy,
  updatedBy,
});
