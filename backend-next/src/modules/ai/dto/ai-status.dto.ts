import { ApiProperty, PickType } from '@nestjs/swagger';
import { ZapStatusDto } from '../../zap/dto/zap.responses';

/** Of the last check: see POST /zap/check for a new one. */
export class ZapHealthDto extends PickType(ZapStatusDto, [
  'status',
  'lastCheckedAt',
]) {}

export class AiStatusDto {
  @ApiProperty({ example: 'ok' }) status!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: {
      type: 'object',
      properties: { status: { type: 'string', enum: ['up', 'down'] } },
    },
    example: { database: { status: 'up' }, redis: { status: 'up' } },
  })
  details!: Record<string, { status: 'up' | 'down' }>;
  @ApiProperty({
    type: ZapHealthDto,
    nullable: true,
    description: 'Null when it cannot be read.',
  })
  zap!: ZapHealthDto | null;
}
