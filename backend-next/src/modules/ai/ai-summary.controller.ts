import { Controller, Get } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import { RequirePermissions } from '../../core/auth/decorators';
import { AiSettingsService } from './ai-settings.service';
import { AiSummaryDto } from './dto/ai-summary.dto';

@ApiTags('AI settings')
@ApiCookieAuth()
@Controller({ path: 'ai/summary', version: '1' })
@RequirePermissions({ aiSettings: ['read'] })
export class AiSummaryController {
  constructor(private readonly settings: AiSettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Which model serves each task, for every role.' })
  @ApiEnvelope(AiSummaryDto)
  @ApiErrors({ 503: 'AI_SERVICE_UNAVAILABLE' })
  summary(): Promise<AiSummaryDto> {
    return this.settings.summary();
  }
}
