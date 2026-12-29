import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import { RequirePermissions } from '../../core/auth/decorators';
import { KnowledgeDto } from './dto/knowledge.responses';
import { KnowledgeService } from './knowledge.service';

const ERRORS = { 403: 'FORBIDDEN', 503: 'AI_SERVICE_UNAVAILABLE' };

/** ADMIN only. Everybody reads its extracts on a finding. */
@ApiTags('Knowledge')
@ApiCookieAuth()
@Controller({ path: 'knowledge', version: '1' })
@RequirePermissions({ aiSettings: ['manage'] })
export class KnowledgeController {
  constructor(private readonly knowledge: KnowledgeService) {}

  @Get()
  @ApiOperation({
    summary: 'The sources of the knowledge base, and its last update.',
  })
  @ApiEnvelope(KnowledgeDto)
  @ApiErrors(ERRORS)
  read(): Promise<KnowledgeDto> {
    return this.knowledge.read();
  }

  @Post('sync')
  @HttpCode(202)
  @ApiOperation({
    summary: 'Read every source again and rebuild the index, in a worker.',
    description:
      'Downloads public documents of OWASP and MITRE. What is there answers until the end, and stays when it fails.',
  })
  @ApiEnvelope(KnowledgeDto, { status: 202 })
  @ApiErrors({
    ...ERRORS,
    409: 'CONFLICT: no embedding model is chosen, Qdrant is not configured, or an update is running',
  })
  sync(): Promise<KnowledgeDto> {
    return this.knowledge.sync();
  }
}
