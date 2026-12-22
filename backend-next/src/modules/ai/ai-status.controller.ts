import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { RequirePermissions } from '../../core/auth/decorators';
import type { ZapStatusDto } from '../zap/dto/zap.responses';
import { AiStatusDto } from './dto/ai-status.dto';

/**
 * Apart from /health/ready on purpose: accounts and projects must keep working
 * while the AI service is down.
 */
@ApiTags('AI settings')
@ApiCookieAuth()
@Controller({ path: 'ai/status', version: '1' })
@RequirePermissions({ aiSettings: ['manage'] })
export class AiStatusController {
  constructor(private readonly ai: AiServiceClient) {}

  @Get()
  @ApiOperation({
    summary: 'The AI service is ready and accepts our credentials.',
    description:
      'Also gives the result of the last ZAP check, without calling ZAP. ZAP being down is not a failure of this service.',
  })
  @ApiEnvelope(AiStatusDto)
  @ApiErrors({ 503: 'AI_SERVICE_UNAVAILABLE' })
  async status(): Promise<AiStatusDto> {
    const [, readiness, zap] = await Promise.all([
      this.ai.call('GET', '/identity'),
      this.ai.call<Omit<AiStatusDto, 'zap'>>('GET', '/health/ready'),
      this.ai.call<ZapStatusDto>('GET', '/zap/status').catch(() => null),
    ]);
    return {
      ...readiness,
      zap: zap && { status: zap.status, lastCheckedAt: zap.lastCheckedAt },
    };
  }
}
