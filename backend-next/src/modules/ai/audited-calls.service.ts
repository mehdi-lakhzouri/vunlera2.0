import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { redactText } from '../../core/logging/redaction';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditOutcome, type Prisma } from '../../generated/prisma/client';
import { type AuditEvent, AuditService } from '../audit/audit.service';

/** The Python service may have to load its LLM library first. */
const CHANGE_TIMEOUT_MS = 15_000;

/** Unchecked: the Python service validates it. */
export type ForwardedBody = Record<string, unknown>;
export type Change = Pick<AuditEvent, 'action' | 'resourceType' | 'resourceId'>;

/**
 * For the audit trail. Keys are redacted by the audit service. This is for a credential
 * pasted into an address, which may be written before the Python service refuses it.
 */
export const redacted = (
  body: object,
  omitted: readonly string[] = [],
): ForwardedBody =>
  JSON.parse(
    JSON.stringify(body, (key, value: unknown) => {
      if (omitted.includes(key)) return undefined;
      return typeof value === 'string' ? redactText(value) : value;
    }),
  ) as ForwardedBody;

/** Changes that the Python service makes, and that the audit trail records here. */
@Injectable()
export class AuditedCallsService {
  constructor(
    private readonly ai: AiServiceClient,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  change<T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body: ForwardedBody | undefined,
    change: Change,
  ): Promise<T> {
    const event = {
      ...change,
      ...(body && { metadata: { changes: redacted(body) } }),
    };
    return this.audited(event, () =>
      this.ai.call<T>(method, path, { body, timeoutMs: CHANGE_TIMEOUT_MS }),
    );
  }

  /**
   * The audit entry is written first and committed last: nothing changes without
   * one. `call` gets the transaction, to lock what its own checks depend on.
   */
  async audited<T>(
    event: AuditEvent,
    call: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.unscoped.$transaction(
        async (tx) => {
          await this.audit.record(event, tx);
          return call(tx);
        },
        { timeout: CHANGE_TIMEOUT_MS + 5_000 },
      );
    } catch (err) {
      // No answer: the change may still have been made, so the attempt is kept.
      if (
        err instanceof AppError &&
        err.code === ErrorCode.AI_SERVICE_UNAVAILABLE
      ) {
        await this.audit.observe({ ...event, outcome: AuditOutcome.FAILURE });
      }
      throw err;
    }
  }
}
