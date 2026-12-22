import { Module } from '@nestjs/common';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { AiSettingsController } from './ai-settings.controller';
import { AiSettingsService } from './ai-settings.service';
import { AiStatusController } from './ai-status.controller';
import { AiSummaryController } from './ai-summary.controller';
import { AuditedCallsService } from './audited-calls.service';

@Module({
  controllers: [AiStatusController, AiSummaryController, AiSettingsController],
  providers: [AiServiceClient, AuditedCallsService, AiSettingsService],
  exports: [AiServiceClient, AuditedCallsService],
})
export class AiModule {}
