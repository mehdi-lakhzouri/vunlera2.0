import { ApiProperty } from '@nestjs/swagger';
import type { MfaStatus } from '../../../common/context/request-context';
import { USER_REF, UserRef } from '../../../common/http/user-ref';
import type { Prisma } from '../../../generated/prisma/client';
import { GlobalRole } from '../../../generated/prisma/enums';
import { isSuspended, statusOf, UserStatus } from '../user-status';

const USER_PROFILE = {
  id: true,
  email: true,
  name: true,
  firstName: true,
  lastName: true,
  phone: true,
  role: true,
  twoFactorEnabled: true,
  lastLoginAt: true,
  createdAt: true,
} satisfies Prisma.UserSelect;

export const PROFILE_VIEW = {
  ...USER_PROFILE,
  _count: { select: { passkeys: true } },
} satisfies Prisma.UserSelect;

export const USER_SUMMARY = {
  ...PROFILE_VIEW,
  banned: true,
  banExpires: true,
  deletedAt: true,
} satisfies Prisma.UserSelect;

const LIVE = { where: { deletedAt: null } } as const;

export const USER_DETAIL = {
  ...USER_SUMMARY,
  emailVerified: true,
  lastLoginMethod: true,
  banReason: true,
  suspendedAt: true,
  suspendedBy: { select: USER_REF },
  deletedBy: { select: USER_REF },
  updatedAt: true,
  _count: {
    select: {
      passkeys: true,
      ownedProjects: LIVE,
      projectMemberships: {
        where: { deletedAt: null, project: { deletedAt: null } },
      },
    },
  },
} satisfies Prisma.UserSelect;

type ProfileRow = Prisma.UserGetPayload<{ select: typeof PROFILE_VIEW }>;
type SummaryRow = Prisma.UserGetPayload<{ select: typeof USER_SUMMARY }>;
type DetailRow = Prisma.UserGetPayload<{ select: typeof USER_DETAIL }>;

/** Who the session belongs to. Readable before MFA is complete. */
export class CurrentUserDto {
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole' }) role!: GlobalRole;
  @ApiProperty({
    enum: ['satisfied', 'enrollment_required', 'step_up_required'],
  })
  mfaStatus!: MfaStatus;
}

export class ProfileDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) firstName!: string | null;
  @ApiProperty({ type: String, nullable: true }) lastName!: string | null;
  @ApiProperty({ type: String, nullable: true }) phone!: string | null;
  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole' }) role!: GlobalRole;
  @ApiProperty() mfaEnabled!: boolean;
  @ApiProperty({ type: Date, nullable: true }) lastLoginAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

export class UserSummaryDto extends ProfileDto {
  @ApiProperty({ enum: UserStatus, enumName: 'UserStatus' })
  status!: UserStatus;
}

class SuspensionDto {
  @ApiProperty({ type: String, nullable: true }) reason!: string | null;
  @ApiProperty({ type: Date, nullable: true }) since!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) expiresAt!: Date | null;
  @ApiProperty({ type: UserRef, nullable: true }) by!: UserRef | null;
}

class DeletionDto {
  @ApiProperty() at!: Date;
  @ApiProperty({ type: UserRef, nullable: true }) by!: UserRef | null;
}

export class UserDto extends UserSummaryDto {
  @ApiProperty() emailVerified!: boolean;
  @ApiProperty({ type: String, nullable: true })
  lastLoginMethod!: string | null;
  @ApiProperty() passkeyCount!: number;
  @ApiProperty({ type: SuspensionDto, nullable: true })
  suspension!: SuspensionDto | null;
  @ApiProperty({ type: DeletionDto, nullable: true })
  deletion!: DeletionDto | null;
  @ApiProperty() ownedProjectCount!: number;
  @ApiProperty() membershipCount!: number;
  @ApiProperty() updatedAt!: Date;
}

export const toProfile = (row: ProfileRow): ProfileDto => ({
  id: row.id,
  email: row.email,
  name: row.name,
  firstName: row.firstName,
  lastName: row.lastName,
  phone: row.phone,
  role: row.role,
  mfaEnabled: row.twoFactorEnabled || row._count.passkeys > 0,
  lastLoginAt: row.lastLoginAt,
  createdAt: row.createdAt,
});

export const toUserSummary = (row: SummaryRow): UserSummaryDto => ({
  ...toProfile(row),
  status: statusOf(row),
});

export const toUser = (row: DetailRow): UserDto => ({
  ...toUserSummary(row),
  emailVerified: row.emailVerified,
  lastLoginMethod: row.lastLoginMethod,
  passkeyCount: row._count.passkeys,
  suspension: isSuspended(row)
    ? {
        reason: row.banReason,
        since: row.suspendedAt,
        expiresAt: row.banExpires,
        by: row.suspendedBy,
      }
    : null,
  deletion: row.deletedAt && { at: row.deletedAt, by: row.deletedBy },
  ownedProjectCount: row._count.ownedProjects,
  membershipCount: row._count.projectMemberships,
  updatedAt: row.updatedAt,
});
