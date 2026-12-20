import { Module } from '@nestjs/common';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { AiSettingsController } from './ai-settings.controller';
import { AiSettingsService } from './ai-settings.service';
import { AiStatusController } from './ai-status.controller';

@Module({
  controllers: [AiStatusController, AiSettingsController],
  providers: [AiServiceClient, AiSettingsService],
})
export class AiModule {}
