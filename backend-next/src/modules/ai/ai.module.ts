import { Module } from '@nestjs/common';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { AiStatusController } from './ai-status.controller';

@Module({
  controllers: [AiStatusController],
  providers: [AiServiceClient],
})
export class AiModule {}
