import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Params } from 'nestjs-pino';
import {
  getRequestContext,
  type RequestContext,
} from '../../common/context/request-context';
import type { Env } from '../../config/env.validation';
import { REDACT_PATHS, REDACTED, redactText } from './redaction';

export const SERVICE_NAME = 'vunlera-backend';

type LoggedRequest = IncomingMessage & {
  originalUrl?: string;
  context?: RequestContext;
};

/** Never the query string: it carries reset and verification tokens. */
const pathOf = (req: LoggedRequest): string =>
  (req.originalUrl ?? req.url ?? '').split('?')[0];

const contextFields = (context: RequestContext | undefined) =>
  context && {
    requestId: context.requestId,
    correlationId: context.correlationId,
    userId: context.principal?.userId,
  };

const serializeError = (err: unknown): unknown => {
  if (!(err instanceof Error)) return err;
  const { code, meta } = err as Error & { code?: unknown; meta?: unknown };
  return {
    type: err.name,
    message: redactText(err.message),
    code,
    meta,
    stack: err.stack && redactText(err.stack),
    cause: err.cause ? serializeError(err.cause) : undefined,
  };
};

const httpFields = (req: LoggedRequest, res: ServerResponse) => ({
  ...contextFields(req.context),
  module: 'Http',
  method: req.method,
  path: pathOf(req),
  statusCode: res.statusCode,
  errorCode: req.context?.errorCode,
});

/**
 * development: readable, colorized output through pino-pretty
 * test:        JSON, silent unless LOG_LEVEL says otherwise
 * production:  JSON; pino-pretty is never loaded (it is a dev dependency)
 */
export function createLoggerOptions(
  env: Pick<Env, 'NODE_ENV' | 'LOG_LEVEL'>,
): Params {
  return {
    renameContext: 'module',
    pinoHttp: {
      level: env.LOG_LEVEL,
      base: { service: SERVICE_NAME, environment: env.NODE_ENV },
      messageKey: 'message',
      errorKey: 'error',
      timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
      formatters: { level: (level) => ({ level }) },
      redact: { paths: REDACT_PATHS, censor: REDACTED },
      mixin: () => contextFields(getRequestContext()) ?? {},

      // Headers and bodies are never logged: the request and response objects
      // are dropped and replaced by the explicit fields of httpFields().
      wrapSerializers: false,
      serializers: {
        req: () => undefined,
        res: () => undefined,
        err: serializeError,
        error: serializeError,
      },
      customAttributeKeys: { responseTime: 'durationMs' },
      autoLogging: {
        ignore: (req) => pathOf(req).startsWith('/health'),
      },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500
          ? 'error'
          : res.statusCode >= 400
            ? 'warn'
            : 'info',
      customSuccessMessage: () => 'Request completed',
      customSuccessObject: (req, res, value: object) => ({
        ...value,
        ...httpFields(req, res),
        eventType: 'http.request.completed',
      }),
      customErrorMessage: () => 'Request failed',
      customErrorObject: (req, res, _err, value: object) => ({
        ...value,
        ...httpFields(req, res),
        eventType: 'http.request.failed',
      }),

      transport:
        env.NODE_ENV === 'development'
          ? {
              target: 'pino-pretty',
              options: {
                colorize: true,
                singleLine: true,
                messageKey: 'message',
                timestampKey: 'timestamp',
                errorLikeObjectKeys: ['error'],
                translateTime: 'SYS:HH:MM:ss.l',
                ignore: 'service,environment,correlationId',
              },
            }
          : undefined,
    },
  };
}
