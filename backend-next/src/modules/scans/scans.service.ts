import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  Paginated,
  type PaginationQueryDto,
} from '../../common/http/pagination';
import { USER_REF } from '../../common/http/user-ref';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { Project, Target } from '../../generated/prisma/client';
import {
  AuditedCallsService,
  type ForwardedBody,
  redacted,
} from '../ai/audited-calls.service';
import { AuditAction } from '../audit/audit.constants';
import type { AuditEvent } from '../audit/audit.service';
import { ProjectAccessService } from '../project-access/project-access.service';
import {
  findTarget,
  lockOpenTarget,
  type Place,
  testingRefusal,
} from '../targets/target-access';
import type { ListScansQueryDto, SearchScansQueryDto } from './dto/scan.query';
import type { ScanSiteNodeDto } from './dto/scan.results';
import type {
  ScanDto,
  ScanListItemDto,
  ScanOptionsDto,
  ScanPreviewDto,
  ScanSearchItemDto,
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
 * The scans of the targets. The Python service holds, checks and runs them; here are
 * the access, the scope, the engagement and the audit.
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

  /** The scans of every target that the user can open. */
  async searchAll(
    principal: Principal,
    query: SearchScansQueryDto,
  ): Promise<Paginated<ScanSearchItemDto>> {
    const { projectId, targetId, status, ...filters } = query;
    const targets = await this.prisma.db.target.findMany({
      where: {
        id: targetId,
        projectId,
        project: this.access.readable(principal),
      },
      select: {
        id: true,
        name: true,
        archivedAt: true,
        project: {
          include: {
            members: {
              where: { userId: principal.userId, deletedAt: null },
              select: { role: true },
            },
          },
        },
      },
    });
    if (targets.length === 0) return new Paginated([], 0, query);

    const { items, total } = await this.ai.call<{
      items: ScanListItemDto[];
      total: number;
    }>('POST', `${SCANS}/search`, {
      body: {
        ...filters,
        statuses: status,
        targetIds: targets.map(({ id }) => id),
      },
    });
    const creators = await this.prisma.db.user.findMany({
      where: { id: { in: items.flatMap(({ createdBy }) => createdBy ?? []) } },
      select: USER_REF,
    });
    const placeOf = new Map(
      targets.map(({ id, name, archivedAt, project }) => [
        id,
        {
          projectName: project.name,
          targetName: name,
          canEdit:
            !archivedAt &&
            this.access.canWrite(principal, project, project.members[0]?.role),
        },
      ]),
    );
    const userOf = new Map(creators.map((user) => [user.id, user]));
    return new Paginated(
      items.flatMap((scan) => {
        const place = placeOf.get(scan.targetId);
        const creator = userOf.get(scan.createdBy ?? '') ?? null;
        return place ? [{ ...scan, ...place, creator }] : [];
      }),
      total,
      query,
    );
  }

  list(
    principal: Principal,
    place: Place,
    query: ListScansQueryDto,
  ): Promise<Paginated<ScanListItemDto>> {
    return this.search(principal, place, '', query);
  }

  /** The scans of a target, or what one of them found. */
  async search<T>(
    principal: Principal,
    place: Place,
    path: string,
    query: PaginationQueryDto,
  ): Promise<Paginated<T>> {
    await this.readable(principal, place);
    const { projectId } = place;
    return this.ai.search(addressOf(place, path), query, { projectId });
  }

  async siteTree(
    principal: Principal,
    place: Place,
    id: string,
    parent?: string,
  ): Promise<ScanSiteNodeDto[]> {
    await this.readable(principal, place);
    const { projectId } = place;
    const under = parent ? `&parent=${encodeURIComponent(parent)}` : '';
    const address = `${addressOf(place, `/${id}/site-tree`)}${under}`;
    return this.ai.call('GET', address, { projectId });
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

  /** Python checks the rest: the configuration, the network, and that ZAP is free. */
  start(actor: Principal, place: Place, id: string) {
    return this.change(
      actor,
      place,
      AuditAction.SCAN_STARTED,
      id,
      { method: 'POST', path: `/${id}/start` },
      (target, project) => {
        const refusal = testingRefusal(target, project);
        if (refusal) throw refusal;
        return {
          scope: scopeOf(target),
          authorizedUntil: project.engagementEndsAt,
        };
      },
    );
  }

  /** Stopping needs no open target: it must stay possible when the rest is not. */
  async cancel(actor: Principal, place: Place, id: string): Promise<ScanDto> {
    await this.access.assertCanWrite(actor, place.projectId);
    await findTarget(this.prisma, place);
    return this.calls.audited(
      this.event(place, AuditAction.SCAN_CANCELLED, id),
      () =>
        this.ai.call<ScanDto>('POST', addressOf(place, `/${id}/cancel`), {
          projectId: place.projectId,
        }),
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
    const { projectId } = place;
    await this.access.assertCanWrite(actor, projectId);
    return this.calls.audited(
      this.event(place, action, id, request.body),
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

  private event(
    { projectId, targetId }: Place,
    action: AuditAction,
    id: string,
    changes?: ForwardedBody,
  ): AuditEvent {
    return {
      action,
      resourceType: 'scan',
      resourceId: id,
      projectId,
      metadata: { targetId, ...(changes && { changes: redacted(changes) }) },
    };
  }
}
