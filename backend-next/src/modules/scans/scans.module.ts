import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { ScanRunsController } from './scan-runs.controller';
import {
  ScanOptionsController,
  ScansController,
  ScanSearchController,
} from './scans.controller';
import { ScansService } from './scans.service';

@Module({
  imports: [AiModule, ProjectAccessModule],
  controllers: [
    ScanOptionsController,
    ScanSearchController,
    ScansController,
    ScanRunsController,
  ],
  providers: [ScansService],
})
export class ScansModule {}
