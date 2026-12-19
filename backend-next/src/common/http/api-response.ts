import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { Request } from 'express';

export class PaginationMeta {
  @ApiProperty() page!: number;
  @ApiProperty() limit!: number;
  @ApiProperty() total!: number;
  @ApiProperty() totalPages!: number;
}

export class ResponseMeta {
  @ApiProperty({ format: 'uuid' }) requestId!: string;
  @ApiProperty({ format: 'date-time' }) timestamp!: string;
  @ApiPropertyOptional({ type: PaginationMeta }) pagination?: PaginationMeta;
}

export class ApiErrorBody {
  @ApiProperty({ example: 'VALIDATION_ERROR' }) code!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ nullable: true, type: Object }) details!: unknown;
}

/** `{ data, meta, error }`: exactly one of `data` and `error` is meaningful. */
export interface ApiResponse<T> {
  data: T | null;
  meta: ResponseMeta;
  error: ApiErrorBody | null;
}

export const buildMeta = (
  req: Request,
  pagination?: PaginationMeta,
): ResponseMeta => ({
  requestId: req.context.requestId,
  timestamp: new Date().toISOString(),
  ...(pagination && { pagination }),
});
