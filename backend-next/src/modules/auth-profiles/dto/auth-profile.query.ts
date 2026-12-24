import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import {
  AuthMethod,
  AuthProfileState,
  AuthProfileStatus,
} from './auth-profile.enums';

export class ListAuthProfilesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Part of the name, of the role or of the test identity.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @ApiPropertyOptional({ enum: AuthMethod, enumName: 'AuthMethod' })
  @IsOptional()
  @IsEnum(AuthMethod)
  method?: AuthMethod;

  @ApiPropertyOptional({
    enum: AuthProfileStatus,
    enumName: 'AuthProfileStatus',
  })
  @IsOptional()
  @IsEnum(AuthProfileStatus)
  status?: AuthProfileStatus;

  @ApiPropertyOptional({
    enum: AuthProfileState,
    enumName: 'AuthProfileState',
    default: AuthProfileState.ACTIVE,
    description: 'DELETED is for ADMIN.',
  })
  @IsOptional()
  @IsEnum(AuthProfileState)
  state: AuthProfileState = AuthProfileState.ACTIVE;
}
