import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { AnalysisBatchesController } from './analysis-batches.controller';
import { AnalysisBatchesService } from './analysis-batches.service';
import { FindingAnalysesController } from './finding-analyses.controller';
import { FindingAnalysesService } from './finding-analyses.service';
import { FindingReviewsController } from './finding-reviews.controller';
import { FindingsController } from './findings.controller';
import { FindingsService } from './findings.service';

@Module({
  imports: [AiModule, ProjectAccessModule],
  controllers: [
    AnalysisBatchesController,
    FindingsController,
    FindingAnalysesController,
    FindingReviewsController,
  ],
  providers: [FindingsService, FindingAnalysesService, AnalysisBatchesService],
})
export class FindingsModule {}
