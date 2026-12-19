import { Module } from '@nestjs/common';
import { SessionPolicyService } from './session-policy.service';

@Module({
  providers: [SessionPolicyService],
  exports: [SessionPolicyService],
})
export class SecurityPoliciesModule {}
