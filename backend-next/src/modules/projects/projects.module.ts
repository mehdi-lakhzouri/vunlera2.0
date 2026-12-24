import { Module } from '@nestjs/common';
import { AuthProfilesModule } from '../auth-profiles/auth-profiles.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { ProjectMembersService } from './project-members.service';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';

@Module({
  imports: [AuthProfilesModule, NotificationsModule, ProjectAccessModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectMembersService],
  exports: [ProjectMembersService],
})
export class ProjectsModule {}
