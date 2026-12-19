import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { GlobalRole } from '../../generated/prisma/enums';

/** The authenticated caller, as validated for the current request. */
export interface Principal {
  readonly userId: string;
  readonly email: string;
  readonly name: string;
  readonly role: GlobalRole;
  readonly sessionId: string;
  /** Sign-in, or the latest confirmation of identity since. */
  readonly authenticatedAt: Date;
  readonly mfaVerified: boolean;
  readonly mfaStatus: MfaStatus;
}

/**
 * satisfied:           second factor proven for this session, or not required
 * enrollment_required: the role requires MFA and the user has no factor yet
 * step_up_required:    the user has a factor but signed in without it
 */
export type MfaStatus =
  'satisfied' | 'enrollment_required' | 'step_up_required';

export interface RequestContext {
  readonly requestId: string;
  readonly correlationId: string;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
  principal?: Principal;
  errorCode?: string;
}

declare global {
  // Express types are extended through this namespace; there is no module form.
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      context: RequestContext;
    }
  }
}

/**
 * Header through which Better Auth receives the client IP. Always overwritten
 * here, so a client cannot choose its own rate-limit bucket or audited address
 * by sending X-Forwarded-For.
 */
export const CLIENT_IP_HEADER = 'x-vunlera-client-ip';

const CORRELATION_ID_FORMAT = /^[\w.-]{8,64}$/;

const storage = new AsyncLocalStorage<RequestContext>();

export const getRequestContext = (): RequestContext | undefined =>
  storage.getStore();

/** Must be the first middleware, so that even rejected bodies are traceable. */
export function requestContextMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  // The request ID is always ours (audit integrity). Callers that need to
  // link several requests send X-Correlation-Id instead.
  const requestId = randomUUID();
  const incoming = req.get('x-correlation-id');
  const ipAddress = req.ip ?? null;
  const context: RequestContext = {
    requestId,
    correlationId:
      incoming && CORRELATION_ID_FORMAT.test(incoming) ? incoming : requestId,
    ipAddress,
    userAgent: req.get('user-agent')?.slice(0, 512) ?? null,
  };

  if (ipAddress) req.headers[CLIENT_IP_HEADER] = ipAddress;
  else delete req.headers[CLIENT_IP_HEADER];

  req.context = context;
  res.setHeader('X-Request-Id', context.requestId);
  res.setHeader('X-Correlation-Id', context.correlationId);
  storage.run(context, next);
}
