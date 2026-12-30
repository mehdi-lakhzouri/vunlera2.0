import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { FindingAnalysesController } from './finding-analyses.controller';
import { FindingAnalysesService } from './finding-analyses.service';
import { FindingsController } from './findings.controller';
import { FindingsService } from './findings.service';

@Module({
  imports: [AiModule, ProjectAccessModule],
  controllers: [FindingsController, FindingAnalysesController],
  providers: [FindingsService, FindingAnalysesService],
})
export class FindingsModule {}
