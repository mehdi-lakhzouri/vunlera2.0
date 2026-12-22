import { ApiProperty } from '@nestjs/swagger';
import { USER_REF, UserRef } from '../../../common/http/user-ref';
import type { Prisma } from '../../../generated/prisma/client';
import {
  ProjectPriority,
  ProjectRole,
  ProjectStatus,
  ProjectType,
  ProjectVisibility,
} from '../../../generated/prisma/enums';
import { EngagementStatus, engagementStatus } from '../engagement';

const SUMMARY = {
  id: true,
  name: true,
  slug: true,
  type: true,
  status: true,
  visibility: true,
  priority: true,
  tags: true,
  ownerId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ProjectSelect;

/** Adds the caller's own membership, to tell what they may do. */
export const summaryFor = (userId: string) =>
  ({
    ...SUMMARY,
    members: {
      where: { userId, deletedAt: null },
      select: { role: true },
    },
  }) satisfies Prisma.ProjectSelect;

export const PROJECT_DETAIL = {
  ...SUMMARY,
  description: true,
  engagementStartsAt: true,
  engagementEndsAt: true,
  authorizationReference: true,
  archivedAt: true,
  deletedAt: true,
  owner: { select: USER_REF },
  createdBy: { select: USER_REF },
  _count: {
    select: {
      members: { where: { deletedAt: null, user: { deletedAt: null } } },
    },
  },
} satisfies Prisma.ProjectSelect;

export type ProjectDetailRow = Prisma.ProjectGetPayload<{
  select: typeof PROJECT_DETAIL;
}>;

/** Visible to non-members when the project is INTERNAL: no sensitive field. */
export class ProjectSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ enum: ProjectType, enumName: 'ProjectType' })
  type!: ProjectType;
  @ApiProperty({ enum: ProjectStatus, enumName: 'ProjectStatus' })
  status!: ProjectStatus;
  @ApiProperty({ enum: ProjectVisibility, enumName: 'ProjectVisibility' })
  visibility!: ProjectVisibility;
  @ApiProperty({ enum: ProjectPriority, enumName: 'ProjectPriority' })
  priority!: ProjectPriority;
  @ApiProperty({ type: [String] }) tags!: string[];
  @ApiProperty({ description: 'The caller owns the project.' })
  isOwner!: boolean;
  @ApiProperty({
    enum: ProjectRole,
    enumName: 'ProjectRole',
    nullable: true,
    description: "The caller's membership.",
  })
  memberRole!: ProjectRole | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class ProjectDto extends ProjectSummaryDto {
  @ApiProperty({ type: String, nullable: true }) description!: string | null;
  @ApiProperty({ type: Date, nullable: true }) engagementStartsAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) engagementEndsAt!: Date | null;
  @ApiProperty({ enum: EngagementStatus, enumName: 'EngagementStatus' })
  engagementStatus!: EngagementStatus;
  @ApiProperty({ type: String, nullable: true })
  authorizationReference!: string | null;
  @ApiProperty({ type: UserRef }) owner!: UserRef;
  @ApiProperty({ type: UserRef, nullable: true }) createdBy!: UserRef | null;
  @ApiProperty({ description: 'Members besides the owner.' })
  memberCount!: number;
  @ApiProperty({ type: Date, nullable: true }) archivedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) deletedAt!: Date | null;
}

type SummaryRow = Prisma.ProjectGetPayload<{
  select: ReturnType<typeof summaryFor>;
}>;

export const toProjectSummary = (
  { members, ownerId, ...project }: SummaryRow,
  userId: string,
): ProjectSummaryDto => ({
  ...project,
  isOwner: ownerId === userId,
  memberRole: members[0]?.role ?? null,
});

export const toProjectDto = (
  { _count, ownerId, ...project }: ProjectDetailRow,
  userId: string,
  memberRole: ProjectRole | null,
): ProjectDto => ({
  ...project,
  isOwner: ownerId === userId,
  memberRole,
  memberCount: _count.members,
  engagementStatus: engagementStatus(project),
});

export const MEMBER_VIEW = {
  role: true,
  createdAt: true,
  user: { select: { ...USER_REF, role: true } },
  addedBy: { select: USER_REF },
} satisfies Prisma.ProjectMemberSelect;

export class ProjectMemberDto {
  @ApiProperty({ type: UserRef }) user!: UserRef;
  @ApiProperty({ enum: ProjectRole, enumName: 'ProjectRole' })
  role!: ProjectRole;
  @ApiProperty({ type: UserRef, nullable: true }) addedBy!: UserRef | null;
  @ApiProperty() createdAt!: Date;
}
