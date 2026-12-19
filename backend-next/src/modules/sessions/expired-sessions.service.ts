import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';

const INTERVAL_MS = 60 * 60 * 1000;

/**
 * Better Auth only removes an expired session when its owner comes back. The
 * others would keep their addresses and browsers in the table for ever.
 */
@Injectable()
export class ExpiredSessionsService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ExpiredSessionsService.name);
  private timer?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onApplicationBootstrap(): void {
    this.timer = setInterval(() => void this.run(), INTERVAL_MS).unref();
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  private async run(): Promise<void> {
    try {
      const count = await this.purge();
      this.logger.log(
        { eventType: 'sessions.purged', count },
        'Expired sessions removed',
      );
    } catch (err) {
      this.logger.error(
        { err, eventType: 'sessions.purge_failed' },
        'Expired sessions could not be removed',
      );
    }
  }

  async purge(): Promise<number> {
    const { count } = await this.prisma.unscoped.session.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    return count;
  }
}
