import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import { MayBeOmitted, ToBoolean, Trim } from '../../../common/http/validators';
import {
  ProjectPriority,
  ProjectRole,
  ProjectStatus,
  ProjectType,
  ProjectVisibility,
} from '../../../generated/prisma/enums';

const MAX_TAGS = 20;
const TAG = /^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,39}$/u;

/** ARCHIVED has its own endpoints. */
const EDITABLE_STATUSES = [ProjectStatus.DRAFT, ProjectStatus.ACTIVE] as const;
type EditableStatus = (typeof EDITABLE_STATUSES)[number];

const normalizeTags = ({ value }: { value: unknown }): unknown =>
  Array.isArray(value)
    ? value.map((tag: unknown) =>
        typeof tag === 'string' ? tag.trim().toLowerCase() : tag,
      )
    : value;

class ProjectFields {
  @ApiProperty({ maxLength: 150 })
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

  @ApiPropertyOptional({ enum: EDITABLE_STATUSES, default: 'DRAFT' })
  @MayBeOmitted()
  @IsIn(EDITABLE_STATUSES)
  status?: EditableStatus;

  @ApiPropertyOptional({
    enum: ProjectVisibility,
    enumName: 'ProjectVisibility',
    default: 'PRIVATE',
    description: 'INTERNAL shows a summary to every signed-in user.',
  })
  @MayBeOmitted()
  @IsEnum(ProjectVisibility)
  visibility?: ProjectVisibility;

  @ApiPropertyOptional({
    enum: ProjectPriority,
    enumName: 'ProjectPriority',
    default: 'MEDIUM',
  })
  @MayBeOmitted()
  @IsEnum(ProjectPriority)
  priority?: ProjectPriority;

  @ApiPropertyOptional({ type: [String], maxItems: MAX_TAGS })
  @MayBeOmitted()
  @Transform(normalizeTags)
  @IsArray()
  @ArrayMaxSize(MAX_TAGS)
  @ArrayUnique()
  @Matches(TAG, {
    each: true,
    message: 'a tag is empty, too long or malformed',
  })
  tags?: string[];

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'Start of the authorised testing period.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  engagementStartsAt?: Date | null;

  @ApiPropertyOptional({
    type: Date,
    nullable: true,
    description: 'End of the period. Set with engagementStartsAt.',
  })
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  engagementEndsAt?: Date | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 255,
    description:
      'Document that authorises the tests: contract, order, signed letter.',
  })
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  authorizationReference?: string | null;
}

export class CreateProjectDto extends ProjectFields {
  @ApiPropertyOptional({
    enum: ProjectType,
    enumName: 'ProjectType',
    default: 'WEB_APPLICATION',
    description: 'What the project tests. Cannot be changed.',
  })
  @MayBeOmitted()
  @IsEnum(ProjectType)
  type?: ProjectType;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'An active ADMIN or PENTESTER. Defaults to the caller.',
  })
  @MayBeOmitted()
  @IsUUID()
  ownerId?: string;
}

export class UpdateProjectDto extends PartialType(ProjectFields, {
  skipNullProperties: false,
}) {}

export class TransferOwnershipDto {
  @ApiProperty({
    format: 'uuid',
    description: 'An active ADMIN or PENTESTER.',
  })
  @IsUUID()
  ownerId!: string;
}

const SORT_FIELDS = ['createdAt', 'updatedAt', 'name'] as const;

export class ListProjectsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name.' })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  search?: string;

  @ApiPropertyOptional({ enum: ProjectStatus, enumName: 'ProjectStatus' })
  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @ApiPropertyOptional({
    enum: ProjectVisibility,
    enumName: 'ProjectVisibility',
  })
  @IsOptional()
  @IsEnum(ProjectVisibility)
  visibility?: ProjectVisibility;

  @ApiPropertyOptional({ enum: ProjectPriority, enumName: 'ProjectPriority' })
  @IsOptional()
  @IsEnum(ProjectPriority)
  priority?: ProjectPriority;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(40)
  tag?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  ownerId?: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Only deleted projects. ADMIN only.',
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

export class NewMemberDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  userId!: string;

  @ApiProperty({
    enum: ProjectRole,
    enumName: 'ProjectRole',
    description: 'A global VIEWER can only be a VIEWER.',
  })
  @IsEnum(ProjectRole)
  role!: ProjectRole;
}

const MAX_NEW_MEMBERS = 50;

export class AddMembersDto {
  @ApiProperty({
    type: [NewMemberDto],
    minItems: 1,
    maxItems: MAX_NEW_MEMBERS,
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_NEW_MEMBERS)
  @ArrayUnique((member: NewMemberDto) => member.userId)
  @ValidateNested({ each: true })
  @Type(() => NewMemberDto)
  members!: NewMemberDto[];
}

export class UpdateMemberDto extends PickType(NewMemberDto, ['role']) {}

export class ListMembersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Part of the name or e-mail address.' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  search?: string;

  @ApiPropertyOptional({ enum: ProjectRole, enumName: 'ProjectRole' })
  @IsOptional()
  @IsEnum(ProjectRole)
  role?: ProjectRole;
}
