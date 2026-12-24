import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsInt, Max, Min } from 'class-validator';
import { USER_REF, UserRef } from '../../../common/http/user-ref';
import { MayBeOmitted } from '../../../common/http/validators';
import type { Prisma } from '../../../generated/prisma/client';
import { GlobalRole } from '../../../generated/prisma/enums';

/** Same range as CHECK authentication_policies_durations_check. */
const MIN_MINUTES = 5;
const MAX_MINUTES = 1440;

export class UpdateSecurityPolicyDto {
  @ApiPropertyOptional({
    description:
      'False: a password is enough, except for the accounts that keep a factor.',
  })
  @MayBeOmitted()
  @IsBoolean()
  mfaRequired?: boolean;

  @ApiPropertyOptional({
    minimum: MIN_MINUTES,
    maximum: MAX_MINUTES,
    description: 'At most sessionMaxMinutes.',
  })
  @MayBeOmitted()
  @IsInt()
  @Min(MIN_MINUTES)
  @Max(MAX_MINUTES)
  idleTimeoutMinutes?: number;

  @ApiPropertyOptional({ minimum: MIN_MINUTES, maximum: MAX_MINUTES })
  @MayBeOmitted()
  @IsInt()
  @Min(MIN_MINUTES)
  @Max(MAX_MINUTES)
  sessionMaxMinutes?: number;
}

export const POLICY_VIEW = {
  role: true,
  mfaRequired: true,
  idleTimeoutMinutes: true,
  sessionMaxMinutes: true,
  updatedAt: true,
  updatedBy: { select: USER_REF },
} satisfies Prisma.AuthenticationPolicySelect;

export class SecurityPolicyDto {
  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole' }) role!: GlobalRole;
  @ApiProperty() mfaRequired!: boolean;
  @ApiProperty({ description: 'Sign-out after this much inactivity.' })
  idleTimeoutMinutes!: number;
  @ApiProperty({ description: 'Sign-out this long after the sign-in.' })
  sessionMaxMinutes!: number;
  @ApiProperty() updatedAt!: Date;
  @ApiProperty({ type: UserRef, nullable: true }) updatedBy!: UserRef | null;
}
