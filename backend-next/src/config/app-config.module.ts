import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AppConfig } from './app-config';
import { validateEnv } from './env.validation';
import { withLocalDockerUrls } from './local-docker-env';

@Global()
@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
      validate: (raw) => validateEnv(withLocalDockerUrls(raw)),
      // Tests must not depend on a developer's .env file.
      ignoreEnvFile: process.env.NODE_ENV === 'test',
    }),
  ],
  providers: [{ provide: AppConfig, useExisting: ConfigService }],
  exports: [AppConfig],
})
export class AppConfigModule {}
