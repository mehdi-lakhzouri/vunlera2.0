import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { AuthProfilesController } from './auth-profiles.controller';
import { AuthProfilesService } from './auth-profiles.service';

@Module({
  imports: [AiModule, ProjectAccessModule],
  controllers: [AuthProfilesController],
  providers: [AuthProfilesService],
})
export class AuthProfilesModule {}
