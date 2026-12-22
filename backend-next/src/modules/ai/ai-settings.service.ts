import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuditOutcome } from '../../generated/prisma/client';
import { type AuditEvent, AuditService } from '../audit/audit.service';
import { AiProfileName } from './dto/ai-settings.enums';
import type {
  AiModelDto,
  AiPolicyDto,
  AiProfileDto,
  AiProviderDto,
  AiProviderTestDto,
} from './dto/ai-settings.responses';
import type { AiSummaryDto } from './dto/ai-summary.dto';

/** The Python service may have to load its LLM library first. */
const CHANGE_TIMEOUT_MS = 15_000;
/** It gives the provider 15 seconds to answer. */
const TEST_TIMEOUT_MS = 30_000;

export type AiBody = Record<string, unknown>;
type Change = Pick<AuditEvent, 'action' | 'resourceType' | 'resourceId'>;

/**
 * Forwards the administration of the LLM providers to the Python service, which
 * validates and stores it. What happens here is the authorization and the audit.
 */
@Injectable()
export class AiSettingsService {
  constructor(
    private readonly ai: AiServiceClient,
    private readonly audit: AuditService,
    private readonly prisma: PrismaService,
  ) {}

  read<T>(path: string): Promise<T> {
    return this.ai.call('GET', `/ai${path}`);
  }

  /** Builds each field by name, so nothing else of the settings can leak. */
  async summary(): Promise<AiSummaryDto> {
    const [policy, profiles, models, providers] = await Promise.all([
      this.read<AiPolicyDto>('/policy'),
      this.read<AiProfileDto[]>('/profiles'),
      this.read<AiModelDto[]>('/models'),
      this.read<AiProviderDto[]>('/providers'),
    ]);
    const tasks = Object.values(AiProfileName).map((name) => {
      const profile = profiles.find((p) => p.name === name);
      const model = models.find((m) => m.id === profile?.primaryModelId);
      const provider = providers.find((p) => p.id === model?.providerId);
      return {
        name,
        available: Boolean(
          policy.enabled &&
          profile?.enabled &&
          model?.enabled &&
          provider?.enabled,
        ),
        model: model?.displayName ?? null,
        providerType: provider?.providerType ?? null,
      };
    });
    return { enabled: policy.enabled, tasks };
  }

  /**
   * The audit entry is written first and committed last: nothing changes without
   * one. The API key in `body` is redacted by the audit service.
   */
  async change<T>(
    method: 'POST' | 'PUT' | 'PATCH',
    path: string,
    body: AiBody,
    change: Change,
  ): Promise<T> {
    const event = { ...change, metadata: { changes: body } };
    try {
      return await this.prisma.unscoped.$transaction(
        async (tx) => {
          await this.audit.record(event, tx);
          return this.ai.call<T>(method, `/ai${path}`, {
            body,
            timeoutMs: CHANGE_TIMEOUT_MS,
          });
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

  async testProvider(id: string, body: AiBody): Promise<AiProviderTestDto> {
    const result = await this.ai.call<AiProviderTestDto>(
      'POST',
      `/ai/providers/${id}/test`,
      { body, timeoutMs: TEST_TIMEOUT_MS },
    );
    await this.audit.observe({
      action: 'AI_PROVIDER_TESTED',
      resourceType: 'ai_provider',
      resourceId: id,
      outcome: result.connected ? AuditOutcome.SUCCESS : AuditOutcome.FAILURE,
      metadata: { ...result },
    });
    return result;
  }
}
