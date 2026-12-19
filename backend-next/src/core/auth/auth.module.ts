import { Global, Module } from '@nestjs/common';
import { SecurityPoliciesModule } from '../../modules/security-policies/security-policies.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginLockoutService } from './login-lockout.service';

@Global()
@Module({
  imports: [SecurityPoliciesModule],
  controllers: [AuthController],
  providers: [AuthService, LoginLockoutService],
  exports: [AuthService],
})
export class AuthModule {}
