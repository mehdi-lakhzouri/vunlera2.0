import { Injectable } from '@nestjs/common';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { AuditedCallsService } from '../ai/audited-calls.service';
import { AuditAction } from '../audit/audit.constants';
import type { KnowledgeDto } from './dto/knowledge.responses';

const KNOWLEDGE = '/knowledge';

@Injectable()
export class KnowledgeService {
  constructor(
    private readonly ai: AiServiceClient,
    private readonly audited: AuditedCallsService,
  ) {}

  read(): Promise<KnowledgeDto> {
    return this.ai.call('GET', KNOWLEDGE);
  }

  sync(): Promise<KnowledgeDto> {
    return this.audited.change(
      'POST',
      `${KNOWLEDGE}/sync`,
      {},
      {
        action: AuditAction.KNOWLEDGE_UPDATE_STARTED,
        resourceType: 'knowledge',
      },
    );
  }
}
