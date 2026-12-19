import { HttpStatus } from '@nestjs/common';
import type { ErrorCode } from './error-codes';

/** Expected failure with a stable code. Rendered by AllExceptionsFilter. */
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details: unknown = null,
  ) {
    super(message);
    this.name = new.target.name;
  }
}
