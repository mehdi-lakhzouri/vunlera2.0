import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ZapCatalogService } from './zap-catalog.service';
import { ZapPoliciesController } from './zap-policies.controller';
import { ZapPoliciesService } from './zap-policies.service';
import { ZapController } from './zap.controller';
import { ZapRulesController } from './zap-rules.controller';
import { ZapRulesService } from './zap-rules.service';
import { ZapService } from './zap.service';

@Module({
  imports: [AiModule],
  controllers: [ZapController, ZapRulesController, ZapPoliciesController],
  providers: [
    ZapService,
    ZapCatalogService,
    ZapRulesService,
    ZapPoliciesService,
  ],
})
export class ZapModule {}
