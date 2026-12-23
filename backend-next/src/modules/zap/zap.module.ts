import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ZapController } from './zap.controller';
import { ZapRulesController } from './zap-rules.controller';
import { ZapRulesService } from './zap-rules.service';
import { ZapService } from './zap.service';

@Module({
  imports: [AiModule],
  controllers: [ZapController, ZapRulesController],
  providers: [ZapService, ZapRulesService],
})
export class ZapModule {}
