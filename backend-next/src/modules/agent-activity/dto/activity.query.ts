import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import { AgentRunStatus } from './activity.enums';

export class ListAgentActivityQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: AgentRunStatus, enumName: 'AgentRunStatus' })
  @IsOptional()
  @IsEnum(AgentRunStatus)
  status?: AgentRunStatus;
}
