import { ApiProperty } from '@nestjs/swagger';
import { ErrorCode } from '../../../common/errors/error-codes';
import type { Prisma } from '../../../generated/prisma/client';
import {
  GlobalRole,
  InvitationStatus,
  ProjectRole,
} from '../../../generated/prisma/enums';
import { effectiveStatus } from '../invitation-status';

class ProjectRef {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
}

class UserRef extends ProjectRef {
  @ApiProperty({ format: 'email' }) email!: string;
}

/** Everything InvitationDto shows. The token hash is never selected. */
export const INVITATION_VIEW = {
  id: true,
  email: true,
  role: true,
  status: true,
  projectRole: true,
  expiresAt: true,
  lastSentAt: true,
  sendCount: true,
  acceptedAt: true,
  revokedAt: true,
  createdAt: true,
  project: { select: { id: true, name: true } },
  invitedBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.UserInvitationSelect;

export type InvitationRow = Prisma.UserInvitationGetPayload<{
  select: typeof INVITATION_VIEW;
}>;

export class InvitationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole' }) role!: GlobalRole;
  @ApiProperty({ enum: InvitationStatus, enumName: 'InvitationStatus' })
  status!: InvitationStatus;
  @ApiProperty({ type: ProjectRef, nullable: true })
  project!: ProjectRef | null;
  @ApiProperty({ enum: ProjectRole, enumName: 'ProjectRole', nullable: true })
  projectRole!: ProjectRole | null;
  @ApiProperty({
    type: UserRef,
    nullable: true,
    description: 'ADMIN who last issued the invitation.',
  })
  invitedBy!: UserRef | null;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Null when the last e-mail could not be sent.',
  })
  lastSentAt!: Date | null;
  @ApiProperty() sendCount!: number;
  @ApiProperty({ type: Date, nullable: true }) acceptedAt!: Date | null;
  @ApiProperty({ type: Date, nullable: true }) revokedAt!: Date | null;
  @ApiProperty() createdAt!: Date;
}

export const toInvitationDto = (row: InvitationRow): InvitationDto => ({
  ...row,
  status: effectiveStatus(row),
});

export class BulkInvitationResultDto {
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ type: InvitationDto, nullable: true })
  invitation!: InvitationDto | null;
  @ApiProperty({
    nullable: true,
    type: String,
    example: ErrorCode.USER_ALREADY_EXISTS,
    description: 'Why this entry was refused. Null when it was invited.',
  })
  errorCode!: ErrorCode | null;
  @ApiProperty({ nullable: true, type: String }) message!: string | null;
}

export class BulkInvitationsDto {
  @ApiProperty() invited!: number;
  @ApiProperty() refused!: number;
  @ApiProperty({
    type: [BulkInvitationResultDto],
    description: 'One result per entry, in the same order.',
  })
  results!: BulkInvitationResultDto[];
}

/** What the activation page needs before the form is submitted. */
export class InvitationPreviewDto {
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole' }) role!: GlobalRole;
  @ApiProperty({ type: String, nullable: true }) projectName!: string | null;
  @ApiProperty({ enum: ProjectRole, enumName: 'ProjectRole', nullable: true })
  projectRole!: ProjectRole | null;
  @ApiProperty() invitedByName!: string;
  @ApiProperty() expiresAt!: Date;
  @ApiProperty({
    description: 'A second factor must be set up at the first sign-in.',
  })
  mfaRequired!: boolean;
}

export class AcceptedInvitationDto {
  @ApiProperty({ format: 'uuid' }) userId!: string;
  @ApiProperty({ format: 'email' }) email!: string;
  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole' }) role!: GlobalRole;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  projectId!: string | null;
  @ApiProperty({
    description:
      'No session is opened. Sign in next; when true, every route stays closed until a second factor is set up.',
  })
  mfaRequired!: boolean;
}
