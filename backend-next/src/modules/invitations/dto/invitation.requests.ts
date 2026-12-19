import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../../../core/auth/auth.constants';
import {
  GlobalRole,
  InvitationStatus,
  ProjectRole,
} from '../../../generated/prisma/enums';
import { INVITATION_TOKEN_FORMAT } from '../invitation-token';
import { MAX_BULK_INVITATIONS } from '../invitations.constants';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const normalizeEmail = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

/** `projectId` and `projectRole` come together or not at all. */
const hasProject = (dto: CreateInvitationDto): boolean =>
  dto.projectId !== undefined || dto.projectRole !== undefined;

export class CreateInvitationDto {
  @ApiProperty({ format: 'email', maxLength: 255 })
  @Transform(normalizeEmail)
  @IsEmail()
  @MaxLength(255)
  email!: string;

  @ApiProperty({ enum: GlobalRole, enumName: 'GlobalRole' })
  @IsEnum(GlobalRole)
  role!: GlobalRole;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Project to join on activation. Requires projectRole.',
  })
  @ValidateIf(hasProject)
  @IsUUID()
  projectId?: string;

  @ApiPropertyOptional({
    enum: ProjectRole,
    enumName: 'ProjectRole',
    description: 'Required with projectId. A VIEWER can only be a VIEWER.',
  })
  @ValidateIf(hasProject)
  @IsEnum(ProjectRole)
  projectRole?: ProjectRole;
}

export class BulkCreateInvitationsDto {
  @ApiProperty({
    type: [CreateInvitationDto],
    minItems: 1,
    maxItems: MAX_BULK_INVITATIONS,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_BULK_INVITATIONS)
  @ValidateNested({ each: true })
  @Type(() => CreateInvitationDto)
  invitations!: CreateInvitationDto[];
}

export class ListInvitationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: InvitationStatus, enumName: 'InvitationStatus' })
  @IsOptional()
  @IsEnum(InvitationStatus)
  status?: InvitationStatus;

  @ApiPropertyOptional({ enum: GlobalRole, enumName: 'GlobalRole' })
  @IsOptional()
  @IsEnum(GlobalRole)
  role?: GlobalRole;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiPropertyOptional({ description: 'Part of the e-mail address.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;
}

export class RevokeInvitationDto {
  @ApiPropertyOptional({
    maxLength: 500,
    description: 'Kept in the audit log.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class InvitationTokenDto {
  @ApiProperty({ description: 'Token received by e-mail.' })
  @IsString()
  @Matches(INVITATION_TOKEN_FORMAT, { message: 'token is malformed' })
  token!: string;
}

/** No control characters or markup: names end up in e-mails. */
const PERSON_NAME = /^[^\p{Cc}<>]+$/u;
const PERSON_NAME_MAX_LENGTH = 80;

/**
 * Role, e-mail and project are absent on purpose: they come from the stored
 * invitation, and unknown properties are rejected.
 */
export class AcceptInvitationDto extends InvitationTokenDto {
  @ApiProperty({ maxLength: PERSON_NAME_MAX_LENGTH })
  @Transform(trim)
  @IsString()
  @MaxLength(PERSON_NAME_MAX_LENGTH)
  @Matches(PERSON_NAME, { message: 'firstName is empty or malformed' })
  firstName!: string;

  @ApiProperty({ maxLength: PERSON_NAME_MAX_LENGTH })
  @Transform(trim)
  @IsString()
  @MaxLength(PERSON_NAME_MAX_LENGTH)
  @Matches(PERSON_NAME, { message: 'lastName is empty or malformed' })
  lastName!: string;

  @ApiProperty({
    format: 'password',
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
  })
  @IsString()
  @MinLength(PASSWORD_MIN_LENGTH)
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}
