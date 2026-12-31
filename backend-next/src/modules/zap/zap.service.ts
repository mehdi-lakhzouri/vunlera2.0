import { Injectable } from '@nestjs/common';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { AuditOutcome } from '../../generated/prisma/client';
import {
  AuditedCallsService,
  type ForwardedBody,
} from '../ai/audited-calls.service';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { ZapStatus } from './dto/zap.enums';
import type {
  ZapAddOnsDto,
  ZapCapabilitiesDto,
  ZapSettingsDto,
  ZapStatusDto,
  ZapSummaryDto,
} from './dto/zap.responses';

/** The service gives ZAP twice the configured timeout, 10 seconds at most. */
const CHECK_TIMEOUT_MS = 25_000;

const RESOURCE = {
  resourceType: 'zap_settings',
  resourceId: 'global',
} as const;

const isAvailable = (status: ZapStatus | null): boolean =>
  status === ZapStatus.CONNECTED || status === ZapStatus.DEGRADED;

/** The Python service talks to ZAP. Here: who may ask for it, and the audit. */
@Injectable()
export class ZapService {
  constructor(
    private readonly ai: AiServiceClient,
    private readonly calls: AuditedCallsService,
    private readonly audit: AuditService,
  ) {}

  read<T>(path: string): Promise<T> {
    return this.ai.call('GET', `/zap${path}`);
  }

  change<T = ZapSettingsDto>(
    action: AuditAction,
    method: 'POST' | 'PUT',
    path: string,
    body: ForwardedBody = {},
  ): Promise<T> {
    return this.calls.change<T>(method, `/zap${path}`, body, {
      action,
      ...RESOURCE,
    });
  }

  /** Builds each field by name, so nothing else of the settings can leak. */
  async summary(): Promise<ZapSummaryDto> {
    const [{ status, version }, { capabilities }] = await Promise.all([
      this.read<ZapStatusDto>('/status'),
      this.read<ZapCapabilitiesDto>('/capabilities'),
    ]);
    const available = isAvailable(status);
    return {
      available,
      version,
      capabilities: capabilities.map((capability) => ({
        name: capability.name,
        available: available && capability.available,
      })),
    };
  }

  /** Both call ZAP, and a check always reads the add-ons again. */
  async check<T extends ZapStatusDto | ZapAddOnsDto>(
    path: '/check' | '/add-ons/refresh',
  ): Promise<T> {
    const result = await this.ai.call<T>('POST', `/zap${path}`, {
      timeoutMs: CHECK_TIMEOUT_MS,
    });
    await this.audit.observe({
      action: AuditAction.ZAP_CONNECTION_TESTED,
      ...RESOURCE,
      outcome: isAvailable(result.status)
        ? AuditOutcome.SUCCESS
        : AuditOutcome.FAILURE,
      metadata: { status: result.status },
    });
    return result;
  }
}
