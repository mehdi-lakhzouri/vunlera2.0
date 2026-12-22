import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProjectAccessModule } from '../project-access/project-access.module';
import { TargetsController } from './targets.controller';
import { TargetsService } from './targets.service';

@Module({
  imports: [NotificationsModule, ProjectAccessModule],
  controllers: [TargetsController],
  providers: [TargetsService],
})
export class TargetsModule {}
