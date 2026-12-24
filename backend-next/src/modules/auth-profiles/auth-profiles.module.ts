import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { AuthProfilesCleanupService } from './auth-profiles-cleanup.service';
import { AuthProfilesController } from './auth-profiles.controller';
import { AuthProfilesService } from './auth-profiles.service';

@Module({
  imports: [AiModule, ProjectAccessModule],
  controllers: [AuthProfilesController],
  providers: [AuthProfilesService, AuthProfilesCleanupService],
  exports: [AuthProfilesCleanupService],
})
export class AuthProfilesModule {}
