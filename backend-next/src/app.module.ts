import { ThrottlerStorageRedisService } from '@nest-lab/throttler-storage-redis';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { seconds, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/http/all-exceptions.filter';
import { ResponseInterceptor } from './common/http/response.interceptor';
import { createValidationPipe } from './common/http/validation.pipe';
import { AppConfig } from './config/app-config';
import { AppConfigModule } from './config/app-config.module';
import { AuthModule } from './core/auth/auth.module';
import { AuthGuard } from './core/auth/guards/auth.guard';
import { PermissionsGuard } from './core/auth/guards/permissions.guard';
import { HealthModule } from './core/health/health.module';
import { LoggingModule } from './core/logging/logging.module';
import { MailModule } from './core/mail/mail.module';
import { PrismaModule } from './core/prisma/prisma.module';
import { RedisModule } from './core/redis/redis.module';
import { RedisService } from './core/redis/redis.service';
import { StorageModule } from './core/storage/storage.module';
import { AccountSecurityModule } from './modules/account-security/account-security.module';
import { AgentActivityModule } from './modules/agent-activity/agent-activity.module';
import { AiModule } from './modules/ai/ai.module';
import { AuditModule } from './modules/audit/audit.module';
import { AuthProfilesModule } from './modules/auth-profiles/auth-profiles.module';
import { FindingsModule } from './modules/findings/findings.module';
import { InvitationsModule } from './modules/invitations/invitations.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { ProjectsModule } from './modules/projects/projects.module';
import { ScansModule } from './modules/scans/scans.module';
import { SessionsModule } from './modules/sessions/sessions.module';
import { TargetsModule } from './modules/targets/targets.module';
import { UsersModule } from './modules/users/users.module';
import { ZapModule } from './modules/zap/zap.module';

@Module({
  imports: [
    AppConfigModule,
    LoggingModule,
    PrismaModule,
    RedisModule,
    MailModule,
    StorageModule,
    ThrottlerModule.forRootAsync({
      inject: [AppConfig, RedisService],
      useFactory: (config: AppConfig, redis: RedisService) => ({
        throttlers: [
          {
            ttl: seconds(
              config.get('RATE_LIMIT_WINDOW_SECONDS', { infer: true }),
            ),
            limit: config.get('RATE_LIMIT_MAX', { infer: true }),
          },
        ],
        skipIf: () => !config.get('RATE_LIMIT_ENABLED', { infer: true }),
        storage: new ThrottlerStorageRedisService(redis.client),
      }),
    }),
    AuditModule,
    AuthModule,
    HealthModule,
    UsersModule,
    SessionsModule,
    AccountSecurityModule,
    InvitationsModule,
    ProjectsModule,
    TargetsModule,
    AiModule,
    ZapModule,
    AuthProfilesModule,
    ScansModule,
    FindingsModule,
    KnowledgeModule,
    AgentActivityModule,
  ],
  providers: [
    // Guards run in this order.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
