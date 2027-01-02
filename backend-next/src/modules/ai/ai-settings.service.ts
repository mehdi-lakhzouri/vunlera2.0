import { Injectable } from '@nestjs/common';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { AuditOutcome } from '../../generated/prisma/client';
import { AuditService } from '../audit/audit.service';
import {
  AuditedCallsService,
  type Change,
  type ForwardedBody,
} from './audited-calls.service';
import { AiProfileName } from './dto/ai-settings.enums';
import type {
  AiModelDto,
  AiPolicyDto,
  AiProfileDto,
  AiProviderDto,
  AiProviderTestDto,
  OllamaDiscoveryDto,
} from './dto/ai-settings.responses';
import type { AiSummaryDto } from './dto/ai-summary.dto';

/** It gives the provider 15 seconds to answer. */
const TEST_TIMEOUT_MS = 30_000;

/**
 * Forwards the administration of the LLM providers to the Python service, which
 * validates and stores it. What happens here is the authorization and the audit.
 */
@Injectable()
export class AiSettingsService {
  constructor(
    private readonly ai: AiServiceClient,
    private readonly audit: AuditService,
    private readonly calls: AuditedCallsService,
  ) {}

  read<T>(path: string): Promise<T> {
    return this.ai.call('GET', `/ai${path}`);
  }

  discoverOllama(body: ForwardedBody): Promise<OllamaDiscoveryDto> {
    return this.ai.call('POST', '/ai/ollama/discover', {
      body,
      timeoutMs: 10_000,
    });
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

  change<T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    body: ForwardedBody | undefined,
    change: Change,
  ): Promise<T> {
    return this.calls.change(method, `/ai${path}`, body, change);
  }

  async testProvider(
    id: string,
    body: ForwardedBody,
  ): Promise<AiProviderTestDto> {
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
