import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { getRequestContext } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { AppConfig } from '../../config/app-config';
import { signServiceToken } from './service-token';

const DEFAULT_TIMEOUT_MS = 4_000;

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH';

interface Envelope {
  data: unknown;
  error: { code: string; message: string; details: unknown } | null;
}

interface CallOptions {
  body?: unknown;
  timeoutMs?: number;
}

const isEnvelope = (value: unknown): value is Envelope =>
  typeof value === 'object' &&
  value !== null &&
  'data' in value &&
  'error' in value;

const isErrorCode = (code: string | undefined): code is ErrorCode =>
  code !== undefined && code in ErrorCode;

/** Calls the Python service on behalf of the current user. */
@Injectable()
export class AiServiceClient {
  private readonly logger = new Logger(AiServiceClient.name);

  constructor(private readonly config: AppConfig) {}

  /** `path` is relative to /api/v1 of the Python service. */
  async call<T>(
    method: Method,
    path: string,
    { body, timeoutMs = DEFAULT_TIMEOUT_MS }: CallOptions = {},
  ): Promise<T> {
    const { status, envelope } = await this.send(method, path, body, timeoutMs);
    if (status < 400) return envelope.data as T;

    const { error } = envelope;
    // The caller's own mistakes come back unchanged. A 401 is not one of them:
    // it means that the two services do not share the same secret.
    if (status < 500 && status !== 401 && error && isErrorCode(error.code)) {
      throw new AppError(error.code, error.message, status, error.details);
    }
    throw this.unavailable({ method, path, status, errorCode: error?.code });
  }

  private async send(
    method: Method,
    path: string,
    body: unknown,
    timeoutMs: number,
  ): Promise<{ status: number; envelope: Envelope }> {
    const url = this.config.get('AI_SERVICE_URL', { infer: true });
    const secret = this.config.get('SERVICE_AUTH_SECRET', { infer: true });
    if (!url || !secret) throw this.unavailable({ reason: 'not configured' });

    const context = getRequestContext();
    try {
      const response = await fetch(new URL(`/api/v1${path}`, url), {
        method,
        headers: {
          authorization: `Bearer ${signServiceToken(secret, { actorId: context?.principal?.userId })}`,
          'content-type': 'application/json',
          ...(context && { 'x-correlation-id': context.correlationId }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        // The token must not follow a redirection to another host.
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const envelope: unknown = await response.json();
      if (!isEnvelope(envelope)) throw new Error('Unexpected response format');
      return { status: response.status, envelope };
    } catch (err) {
      throw this.unavailable({ method, path, err });
    }
  }

  private unavailable(fields: Record<string, unknown>): AppError {
    this.logger.error(
      { ...fields, eventType: 'ai_service.call_failed' },
      'The AI service did not answer as expected',
    );
    return new AppError(
      ErrorCode.AI_SERVICE_UNAVAILABLE,
      'The AI service is unavailable.',
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }
}
