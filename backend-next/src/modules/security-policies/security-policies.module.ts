import { Module } from '@nestjs/common';
import { NotificationsModule } from '../notifications/notifications.module';
import { SecurityPoliciesController } from './security-policies.controller';
import { SecurityPoliciesService } from './security-policies.service';
import { SessionPolicyService } from './session-policy.service';

@Module({
  imports: [NotificationsModule],
  controllers: [SecurityPoliciesController],
  providers: [SecurityPoliciesService, SessionPolicyService],
  exports: [SessionPolicyService],
})
export class SecurityPoliciesModule {}
