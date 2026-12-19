import { Module } from '@nestjs/common';
import { SecurityPoliciesModule } from '../security-policies/security-policies.module';
import { AccountSecurityController } from './account-security.controller';
import { AccountSecurityService } from './account-security.service';

@Module({
  imports: [SecurityPoliciesModule],
  controllers: [AccountSecurityController],
  providers: [AccountSecurityService],
})
export class AccountSecurityModule {}
