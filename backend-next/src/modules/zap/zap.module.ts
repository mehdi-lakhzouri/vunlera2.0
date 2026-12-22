import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ZapController } from './zap.controller';
import { ZapService } from './zap.service';

@Module({
  imports: [AiModule],
  controllers: [ZapController],
  providers: [ZapService],
})
export class ZapModule {}
