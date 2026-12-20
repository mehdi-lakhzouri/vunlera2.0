import { ApiProperty } from '@nestjs/swagger';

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
}
