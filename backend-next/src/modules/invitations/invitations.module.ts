import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SecurityPoliciesModule } from '../security-policies/security-policies.module';
import { InvitationAcceptanceService } from './invitation-acceptance.service';
import { InvitationsController } from './invitations.controller';
import { InvitationsService } from './invitations.service';

@Module({
  imports: [NotificationsModule, SecurityPoliciesModule],
  controllers: [InvitationsController],
  providers: [InvitationsService, InvitationAcceptanceService],
})
export class InvitationsModule {}
