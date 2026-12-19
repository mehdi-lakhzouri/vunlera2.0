import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { AppConfig } from '../../config/app-config';
import { createLoggerOptions } from './logger.options';

/**
 * Structured logging for the whole application. Code keeps using Nest's
 * `Logger`: `logger.log({ eventType: 'x', ...fields }, 'Message')`.
 */
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [AppConfig],
      useFactory: (config: AppConfig) =>
        createLoggerOptions({
          NODE_ENV: config.get('NODE_ENV', { infer: true }),
          LOG_LEVEL: config.get('LOG_LEVEL', { infer: true }),
        }),
    }),
  ],
})
export class LoggingModule {}
