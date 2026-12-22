import { HttpStatus } from '@nestjs/common';
import { ErrorCode } from './error-codes';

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

/** A rule that a DTO cannot check, answered like those it can. */
export const invalidField = (field: string, message: string) =>
  new AppError(
    ErrorCode.VALIDATION_ERROR,
    'Request validation failed.',
    HttpStatus.BAD_REQUEST,
    [{ field, messages: [message] }],
  );
