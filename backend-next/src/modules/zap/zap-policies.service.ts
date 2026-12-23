import { Injectable } from '@nestjs/common';
import type { Paginated } from '../../common/http/pagination';
import type { GlobalRole } from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import type {
  ListZapPoliciesQueryDto,
  ListZapPolicyRulesQueryDto,
} from './dto/zap-policies.query';
import type {
  ZapPoliciesSyncDto,
  ZapPolicyCompatibilityDto,
  ZapPolicyDto,
  ZapPolicyListItemDto,
  ZapPolicyRuleDto,
  ZapPolicyStatsDto,
} from './dto/zap-policies.responses';
import { ZapCatalogService } from './zap-catalog.service';

const POLICIES = '/zap/policies';

@Injectable()
export class ZapPoliciesService {
  constructor(private readonly catalog: ZapCatalogService) {}

  list(
    query: ListZapPoliciesQueryDto,
  ): Promise<Paginated<ZapPolicyListItemDto>> {
    return this.catalog.search(POLICIES, query);
  }

  get(id: string): Promise<ZapPolicyDto> {
    return this.catalog.read(`${POLICIES}/${id}`);
  }

  rules(
    id: string,
    query: ListZapPolicyRulesQueryDto,
  ): Promise<Paginated<ZapPolicyRuleDto>> {
    return this.catalog.search(`${POLICIES}/${id}/rules`, query);
  }

  compatibility(id: string): Promise<ZapPolicyCompatibilityDto> {
    return this.catalog.read(`${POLICIES}/${id}/compatibility`);
  }

  stats(): Promise<ZapPolicyStatsDto> {
    return this.catalog.read(`${POLICIES}/stats`);
  }

  syncStatus(role: GlobalRole): Promise<ZapPoliciesSyncDto> {
    return this.catalog.syncStatus(POLICIES, role);
  }

  sync(): Promise<ZapPoliciesSyncDto> {
    return this.catalog.sync(
      POLICIES,
      AuditAction.ZAP_POLICIES_SYNCED,
      'zap_policies',
    );
  }
}
