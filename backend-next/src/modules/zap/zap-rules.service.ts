import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { Paginated } from '../../common/http/pagination';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { hasPermission } from '../../core/auth/access-control';
import { AuditOutcome, type GlobalRole } from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { ZapSyncStatus } from './dto/zap.enums';
import type { ListZapRulesQueryDto } from './dto/zap-rules.query';
import type {
  ZapRuleDto,
  ZapRuleListItemDto,
  ZapRulesSyncDto,
  ZapRuleStatsDto,
} from './dto/zap-rules.responses';

/** The service gives up after 25 seconds and then answers why. */
const SYNC_TIMEOUT_MS = 35_000;

const EVENT = {
  action: AuditAction.ZAP_RULES_SYNCED,
  resourceType: 'zap_rules',
  resourceId: 'global',
} as const;

/** The Python service keeps the catalog. Here: who may read what, and the audit. */
@Injectable()
export class ZapRulesService {
  constructor(
    private readonly ai: AiServiceClient,
    private readonly audit: AuditService,
  ) {}

  async list(
    query: ListZapRulesQueryDto,
  ): Promise<Paginated<ZapRuleListItemDto>> {
    const parameters = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        parameters.set(name, String(value));
      }
    }
    const { items, total } = await this.ai.call<{
      items: ZapRuleListItemDto[];
      total: number;
    }>('GET', `/zap/rules?${parameters.toString()}`);
    return new Paginated(items, total, query);
  }

  get(id: string): Promise<ZapRuleDto> {
    return this.ai.call('GET', `/zap/rules/${id}`);
  }

  stats(): Promise<ZapRuleStatsDto> {
    return this.ai.call('GET', '/zap/rules/stats');
  }

  /** The reason of a failure says how ZAP is configured: only for who manages it. */
  async syncStatus(role: GlobalRole): Promise<ZapRulesSyncDto> {
    const state = await this.ai.call<ZapRulesSyncDto>(
      'GET',
      '/zap/rules/sync-status',
    );
    return hasPermission(role, { zap: ['manage'] })
      ? state
      : { ...state, message: null };
  }

  async sync(): Promise<ZapRulesSyncDto> {
    try {
      const state = await this.ai.call<ZapRulesSyncDto>(
        'POST',
        '/zap/rules/sync',
        { timeoutMs: SYNC_TIMEOUT_MS },
      );
      const { status, added, modified, unavailable, message } = state;
      const succeeded = status === ZapSyncStatus.SUCCEEDED;
      await this.audit.observe({
        ...EVENT,
        outcome: succeeded ? AuditOutcome.SUCCESS : AuditOutcome.FAILURE,
        metadata: succeeded ? { added, modified, unavailable } : { message },
      });
      return state;
    } catch (err) {
      // No answer: the rules may still have changed. A refusal changed nothing.
      if (
        err instanceof AppError &&
        err.code === ErrorCode.AI_SERVICE_UNAVAILABLE
      ) {
        await this.audit.observe({ ...EVENT, outcome: AuditOutcome.FAILURE });
      }
      throw err;
    }
  }
}
