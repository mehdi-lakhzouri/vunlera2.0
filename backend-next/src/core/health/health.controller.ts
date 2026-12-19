import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorService,
} from '@nestjs/terminus';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

const PROBE_TIMEOUT_MS = 3_000;

const withTimeout = async (probe: Promise<unknown>): Promise<void> => {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error('Probe timed out')),
      PROBE_TIMEOUT_MS,
    );
  });
  try {
    await Promise.race([probe, timeout]);
  } finally {
    clearTimeout(timer);
  }
};

/** Served outside /api/v1 so that probes survive API version changes. */
@ApiTags('Health')
@Public()
@SkipThrottle()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicators: HealthIndicatorService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get('live')
  @ApiOperation({ summary: 'The process is up. Checks no dependency.' })
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  @HealthCheck({ swaggerDocumentation: false })
  @ApiOperation({ summary: 'PostgreSQL and Redis are reachable.' })
  ready(): Promise<HealthCheckResult> {
    return this.health.check([
      () =>
        this.probe('database', () => this.prisma.unscoped.$queryRaw`SELECT 1`),
      () => this.probe('redis', () => this.redis.client.ping()),
    ]);
  }

  private async probe(name: string, run: () => PromiseLike<unknown>) {
    const indicator = this.indicators.check(name);
    try {
      await withTimeout(Promise.resolve(run()));
      return indicator.up();
    } catch {
      // No driver message: it may contain hosts or credentials.
      return indicator.down();
    }
  }
}
