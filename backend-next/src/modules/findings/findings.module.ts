import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { FindingsController } from './findings.controller';
import { FindingsService } from './findings.service';

@Module({
  imports: [AiModule, ProjectAccessModule],
  controllers: [FindingsController],
  providers: [FindingsService],
})
export class FindingsModule {}
