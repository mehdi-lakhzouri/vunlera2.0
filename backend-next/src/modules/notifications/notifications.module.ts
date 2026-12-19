import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { SecurityAlertsService } from './security-alerts.service';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, SecurityAlertsService],
  exports: [NotificationsService, SecurityAlertsService],
})
export class NotificationsModule {}
