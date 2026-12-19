import { Global, Module } from '@nestjs/common';
import { NotificationsModule } from '../../modules/notifications/notifications.module';
import { SecurityPoliciesModule } from '../../modules/security-policies/security-policies.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { BreachedPasswordService } from './breached-password.service';
import { LoginLockoutService } from './login-lockout.service';

@Global()
@Module({
  imports: [NotificationsModule, SecurityPoliciesModule],
  controllers: [AuthController],
  providers: [AuthService, BreachedPasswordService, LoginLockoutService],
  exports: [AuthService, LoginLockoutService],
})
export class AuthModule {}
