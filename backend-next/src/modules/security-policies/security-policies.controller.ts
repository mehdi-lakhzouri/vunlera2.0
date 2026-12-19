import {
  Body,
  Controller,
  Get,
  Param,
  ParseEnumPipe,
  Patch,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import {
  CurrentUser,
  RequireFreshSession,
  RequirePermissions,
} from '../../core/auth/decorators';
import { GlobalRole } from '../../generated/prisma/enums';
import {
  SecurityPolicyDto,
  UpdateSecurityPolicyDto,
} from './dto/security-policy.dto';
import { SecurityPoliciesService } from './security-policies.service';

@ApiTags('Security policies')
@ApiCookieAuth()
@Controller({ path: 'security-policies', version: '1' })
@RequirePermissions({ systemSettings: ['manage'] })
export class SecurityPoliciesController {
  constructor(private readonly policies: SecurityPoliciesService) {}

  @Get()
  @ApiOperation({ summary: 'Session and MFA rules of the three roles.' })
  @ApiEnvelope(SecurityPolicyDto, { list: true })
  list(): Promise<SecurityPolicyDto[]> {
    return this.policies.list();
  }

  @Patch(':role')
  @RequireFreshSession()
  @ApiOperation({
    summary: 'Change the rules of a role, for open sessions too.',
  })
  @ApiParam({ name: 'role', enum: GlobalRole, enumName: 'GlobalRole' })
  @ApiEnvelope(SecurityPolicyDto)
  @ApiErrors({
    400: 'VALIDATION_ERROR',
    403: 'FORBIDDEN, SESSION_NOT_FRESH',
    409: 'MFA_REQUIRED_BY_POLICY',
  })
  update(
    @CurrentUser() actor: Principal,
    @Param('role', new ParseEnumPipe(GlobalRole)) role: GlobalRole,
    @Body() dto: UpdateSecurityPolicyDto,
  ): Promise<SecurityPolicyDto> {
    return this.policies.update(actor, role, dto);
  }
}
