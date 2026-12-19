import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { AppError } from '../errors/app-error';
import { ErrorCode } from '../errors/error-codes';
import { ApiErrorBody, ApiResponse, buildMeta } from './api-response';

const CODE_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.BAD_REQUEST,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
  [HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
  [HttpStatus.PAYLOAD_TOO_LARGE]: ErrorCode.PAYLOAD_TOO_LARGE,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.RATE_LIMIT_EXCEEDED,
  [HttpStatus.SERVICE_UNAVAILABLE]: ErrorCode.SERVICE_UNAVAILABLE,
};

interface ResolvedError extends ApiErrorBody {
  status: number;
}

/** Errors of Express middleware (body parser) that are the client's fault. */
interface ClientHttpError extends Error {
  expose: true;
  statusCode: number;
}

const isClientHttpError = (error: unknown): error is ClientHttpError =>
  error instanceof Error &&
  'expose' in error &&
  error.expose === true &&
  'statusCode' in error &&
  typeof error.statusCode === 'number' &&
  error.statusCode >= 400 &&
  error.statusCode < 500;

/** Renders every failure as `{ data: null, meta, error }`. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const req = host.switchToHttp().getRequest<Request>();
    const res = host.switchToHttp().getResponse<Response>();
    const { status, ...error } = this.resolve(exception);

    req.context.errorCode = error.code;
    if (status >= 500) {
      this.logger.error(
        { err: exception, eventType: 'http.error', errorCode: error.code },
        'Request failed',
      );
    }
    // A streamed response may already be under way; it cannot be replaced.
    if (res.headersSent) {
      res.end();
      return;
    }
    const body: ApiResponse<never> = {
      data: null,
      meta: buildMeta(req),
      error,
    };
    res.status(status).json(body);
  }

  private resolve(exception: unknown): ResolvedError {
    if (exception instanceof AppError) {
      const { status, code, message, details } = exception;
      return { status, code, message, details };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const response = exception.getResponse();
      return {
        status,
        code:
          CODE_BY_STATUS[status] ??
          (status >= 500
            ? ErrorCode.INTERNAL_SERVER_ERROR
            : ErrorCode.BAD_REQUEST),
        message: exception.message,
        // Terminus reports which dependency is down.
        details:
          typeof response === 'object' && 'details' in response
            ? response.details
            : null,
      };
    }
    if (isClientHttpError(exception)) {
      const { statusCode: status, message } = exception;
      return {
        status,
        code: CODE_BY_STATUS[status] ?? ErrorCode.BAD_REQUEST,
        message,
        details: null,
      };
    }
    // Everything else is unexpected: the client learns nothing about it.
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      code: ErrorCode.INTERNAL_SERVER_ERROR,
      message: 'An unexpected error occurred.',
      details: null,
    };
  }
}
