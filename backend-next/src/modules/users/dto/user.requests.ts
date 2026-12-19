import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinDate,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import {
  IsPersonName,
  MayBeOmitted,
  PERSON_NAME_MAX_LENGTH,
  ToBoolean,
  Trim,
} from '../../../common/http/validators';
import { GlobalRole } from '../../../generated/prisma/enums';
import { UserStatus } from '../user-status';

/** The e-mail address is absent: it identifies the account. */
export class UpdateProfileDto {
  @ApiPropertyOptional({ maxLength: PERSON_NAME_MAX_LENGTH })
  @MayBeOmitted()
  @IsPersonName()
  firstName?: string;

  @ApiPropertyOptional({ maxLength: PERSON_NAME_MAX_LENGTH })
  @MayBeOmitted()
  @IsPersonName()
  lastName?: string;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    example: '+33612345678',
    description: 'International format (E.164).',
  })
  @IsOptional()
  @Trim()
  @Matches(/^\+[1-9]\d{6,14}$/, {
    message: 'phone must use the international format, e.g. +33612345678',
  })
  phone?: string | null;
}

export class ChangeRoleDto {
  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole' })
  @IsEnum(GlobalRole)
  role!: GlobalRole;
}

export class SuspendUserDto {
  @ApiProperty({
    maxLength: 500,
    description: 'Visible to administrators only.',
  })
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason!: string;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'End of the suspension. Without it, it lasts until lifted.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  @MinDate(() => new Date(), { message: 'expiresAt must be in the future' })
  expiresAt?: Date | null;
}

const SORT_FIELDS = [
  'name',
  'email',
  'role',
  'createdAt',
  'lastLoginAt',
] as const;

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name or address.' })
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(255)
  search?: string;

  @ApiPropertyOptional({ enum: GlobalRole, enumName: 'GlobalRole' })
  @IsOptional()
  @IsEnum(GlobalRole)
  role?: GlobalRole;

  @ApiPropertyOptional({
    enum: UserStatus,
    enumName: 'UserStatus',
    description: 'Without it: every account that is not deleted.',
  })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;

  @ApiPropertyOptional({ description: 'Has an authenticator or a passkey.' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  mfaEnabled?: boolean;

  @ApiPropertyOptional({ enum: SORT_FIELDS, default: 'createdAt' })
  @IsIn(SORT_FIELDS)
  sortBy: (typeof SORT_FIELDS)[number] = 'createdAt';

  @ApiPropertyOptional({ enum: ['asc', 'desc'], default: 'desc' })
  @IsIn(['asc', 'desc'])
  sortOrder: 'asc' | 'desc' = 'desc';
}
