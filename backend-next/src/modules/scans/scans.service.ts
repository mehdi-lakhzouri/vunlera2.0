import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { ErrorCode } from '../../common/errors/error-codes';
import type { Paginated } from '../../common/http/pagination';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { Project, Target } from '../../generated/prisma/client';
import {
  AuditedCallsService,
  type ForwardedBody,
  redacted,
} from '../ai/audited-calls.service';
import { AuditAction } from '../audit/audit.constants';
import { ProjectAccessService } from '../project-access/project-access.service';
import {
  findTarget,
  lockOpenTarget,
  type Place,
  testingRefusal,
} from '../targets/target-access';
import type { ListScansQueryDto } from './dto/scan.query';
import type {
  ScanDto,
  ScanListItemDto,
  ScanOptionsDto,
  ScanPreviewDto,
} from './dto/scan.responses';

const SCANS = '/scans';

const addressOf = ({ targetId }: Place, path = ''): string =>
  `${SCANS}${path}?targetId=${targetId}`;

/** The only scope that a scan gets: never one from the request. */
const scopeOf = (target: Target) => ({
  revision: target.scopeRevision,
  baseUrl: target.baseUrl,
  allowedOrigins: target.allowedOrigins,
  includePaths: target.includePaths,
  excludePaths: target.excludePaths,
});

/**
 * Scans, prepared and validated. The Python service holds them and checks their
 * configuration; here are the access, the scope, the engagement and the audit.
 */
@Injectable()
export class ScansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly ai: AiServiceClient,
    private readonly calls: AuditedCallsService,
  ) {}

  options(): Promise<ScanOptionsDto> {
    return this.ai.call('GET', `${SCANS}/options`);
  }

  async list(
    principal: Principal,
    place: Place,
    query: ListScansQueryDto,
  ): Promise<Paginated<ScanListItemDto>> {
    await this.readable(principal, place);
    const { projectId } = place;
    return this.ai.search(addressOf(place), query, { projectId });
  }

  async get(principal: Principal, place: Place, id: string): Promise<ScanDto> {
    await this.readable(principal, place);
    const { projectId } = place;
    return this.ai.call('GET', addressOf(place, `/${id}`), { projectId });
  }

  /** Saves nothing, and tells everything that would prevent the validation. */
  async preview(
    principal: Principal,
    place: Place,
    body: ForwardedBody,
  ): Promise<ScanPreviewDto> {
    const { projectId } = place;
    await this.access.assertCanWrite(principal, projectId);
    const target = await findTarget(this.prisma, place);
    const project = await this.prisma.db.project.findUniqueOrThrow({
      where: { id: projectId },
    });
    const { configuration, issues } = await this.ai.call<ScanPreviewDto>(
      'POST',
      addressOf(place, '/preview'),
      { projectId, body: { ...body, scope: scopeOf(target) } },
    );
    const refusal = testingRefusal(target, project);
    if (!refusal) return { configuration, issues };
    const field =
      refusal.code === ErrorCode.TARGET_SCOPE_NOT_APPROVED
        ? 'scope'
        : 'engagement';
    return {
      configuration,
      issues: [{ field, message: refusal.message }, ...issues],
    };
  }

  create(actor: Principal, place: Place, body: ForwardedBody) {
    const id = randomUUID();
    return this.change(actor, place, AuditAction.SCAN_CREATED, id, {
      method: 'POST',
      path: '',
      body: { ...body, id },
    });
  }

  update(actor: Principal, place: Place, id: string, body: ForwardedBody) {
    return this.change(actor, place, AuditAction.SCAN_UPDATED, id, {
      method: 'PATCH',
      path: `/${id}`,
      body,
    });
  }

  archive(actor: Principal, place: Place, id: string) {
    return this.change(actor, place, AuditAction.SCAN_ARCHIVED, id, {
      method: 'POST',
      path: `/${id}/archive`,
    });
  }

  /** The scope and the period are read under the lock that their changes take. */
  validate(actor: Principal, place: Place, id: string) {
    return this.change(
      actor,
      place,
      AuditAction.SCAN_VALIDATED,
      id,
      { method: 'POST', path: `/${id}/validate` },
      (target, project) => {
        const refusal = testingRefusal(target, project);
        if (refusal) throw refusal;
        return { scope: scopeOf(target) };
      },
    );
  }

  private async readable(principal: Principal, place: Place): Promise<void> {
    await this.access.assertCanRead(principal, place.projectId);
    await findTarget(this.prisma, place);
  }

  private async change(
    actor: Principal,
    place: Place,
    action: AuditAction,
    id: string,
    request: { method: 'POST' | 'PATCH'; path: string; body?: ForwardedBody },
    authorise?: (target: Target, project: Project) => ForwardedBody,
  ): Promise<ScanDto> {
    const { projectId, targetId } = place;
    await this.access.assertCanWrite(actor, projectId);
    return this.calls.audited(
      {
        action,
        resourceType: 'scan',
        resourceId: id,
        projectId,
        metadata: {
          targetId,
          ...(request.body && { changes: redacted(request.body) }),
        },
      },
      async (tx) => {
        const { target, project } = await lockOpenTarget(tx, place);
        return this.ai.call<ScanDto>(
          request.method,
          addressOf(place, request.path),
          { projectId, body: authorise?.(target, project) ?? request.body },
        );
      },
    );
  }
}
