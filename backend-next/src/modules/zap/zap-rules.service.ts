import { Injectable } from '@nestjs/common';
import type { Paginated } from '../../common/http/pagination';
import type { GlobalRole } from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import type { ListZapRulesQueryDto } from './dto/zap-rules.query';
import type {
  ZapRuleDto,
  ZapRuleListItemDto,
  ZapRulesSyncDto,
  ZapRuleStatsDto,
} from './dto/zap-rules.responses';
import { ZapCatalogService } from './zap-catalog.service';

const RULES = '/zap/rules';

@Injectable()
export class ZapRulesService {
  constructor(private readonly catalog: ZapCatalogService) {}

  list(query: ListZapRulesQueryDto): Promise<Paginated<ZapRuleListItemDto>> {
    return this.catalog.search(RULES, query);
  }

  get(id: string): Promise<ZapRuleDto> {
    return this.catalog.read(`${RULES}/${id}`);
  }

  stats(): Promise<ZapRuleStatsDto> {
    return this.catalog.read(`${RULES}/stats`);
  }

  syncStatus(role: GlobalRole): Promise<ZapRulesSyncDto> {
    return this.catalog.syncStatus(RULES, role);
  }

  sync(): Promise<ZapRulesSyncDto> {
    return this.catalog.sync(RULES, AuditAction.ZAP_RULES_SYNCED, 'zap_rules');
  }
}
