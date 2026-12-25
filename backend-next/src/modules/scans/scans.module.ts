import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { ScanOptionsController, ScansController } from './scans.controller';
import { ScansService } from './scans.service';

@Module({
  imports: [AiModule, ProjectAccessModule],
  controllers: [ScanOptionsController, ScansController],
  providers: [ScansService],
})
export class ScansModule {}
