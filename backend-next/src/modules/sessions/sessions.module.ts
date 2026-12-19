import { Module } from '@nestjs/common';
import { SecurityPoliciesModule } from '../security-policies/security-policies.module';
import { ExpiredSessionsService } from './expired-sessions.service';
import {
  SessionsController,
  UserSessionsController,
} from './sessions.controller';
import { SessionsService } from './sessions.service';

@Module({
  imports: [SecurityPoliciesModule],
  controllers: [SessionsController, UserSessionsController],
  providers: [SessionsService, ExpiredSessionsService],
})
export class SessionsModule {}
