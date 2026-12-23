import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { Paginated, PaginationQueryDto } from '../../common/http/pagination';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { hasPermission } from '../../core/auth/access-control';
import { AuditOutcome, type GlobalRole } from '../../generated/prisma/client';
import type { AuditAction, AuditResource } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { ZapSyncStatus } from './dto/zap.enums';

/** The service gives up after 25 seconds and then answers why. */
const SYNC_TIMEOUT_MS = 35_000;

interface SyncState {
  status: ZapSyncStatus | null;
  message: string | null;
  added: number | null;
  modified: number | null;
  unavailable: number | null;
}

/** What the catalogs of ZAP have in common. The Python service keeps them. */
@Injectable()
export class ZapCatalogService {
  constructor(
    private readonly ai: AiServiceClient,
    private readonly audit: AuditService,
  ) {}

  read<T>(path: string): Promise<T> {
    return this.ai.call('GET', path);
  }

  async search<T>(
    path: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<T>> {
    const parameters = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        parameters.set(name, String(value));
      }
    }
    const { items, total } = await this.ai.call<{ items: T[]; total: number }>(
      'GET',
      `${path}?${parameters.toString()}`,
    );
    return new Paginated(items, total, query);
  }

  /** The reason of a failure says how ZAP is configured: only for who manages it. */
  async syncStatus<T extends SyncState>(
    catalog: string,
    role: GlobalRole,
  ): Promise<T> {
    const state = await this.ai.call<T>('GET', `${catalog}/sync-status`);
    return hasPermission(role, { zap: ['manage'] })
      ? state
      : { ...state, message: null };
  }

  async sync<T extends SyncState>(
    catalog: string,
    action: AuditAction,
    resourceType: AuditResource,
  ): Promise<T> {
    const event = { action, resourceType, resourceId: 'global' };
    try {
      const state = await this.ai.call<T>('POST', `${catalog}/sync`, {
        timeoutMs: SYNC_TIMEOUT_MS,
      });
      const { status, added, modified, unavailable, message } = state;
      const succeeded = status === ZapSyncStatus.SUCCEEDED;
      await this.audit.observe({
        ...event,
        outcome: succeeded ? AuditOutcome.SUCCESS : AuditOutcome.FAILURE,
        metadata: succeeded ? { added, modified, unavailable } : { message },
      });
      return state;
    } catch (err) {
      // No answer: the catalog may still have changed. A refusal changed nothing.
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
