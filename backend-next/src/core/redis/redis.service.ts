import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { AppConfig } from '../../config/app-config';

/**
 * Shared connection for sessions, rate limits and login lockout. Commands fail
 * quickly when Redis is down, so requests are refused instead of hanging.
 */
@Injectable()
export class RedisService implements OnModuleDestroy {
  readonly client: Redis;
  private readonly logger = new Logger(RedisService.name);

  constructor(config: AppConfig) {
    this.client = new Redis(config.get('REDIS_URL', { infer: true }), {
      connectTimeout: 5_000,
      commandTimeout: 3_000,
      maxRetriesPerRequest: 1,
    });
    this.client.on('error', (err: Error) =>
      this.logger.error(
        { err, eventType: 'redis.connection_error' },
        'Redis connection error',
      ),
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.quit().catch(() => this.client.disconnect());
  }
}
