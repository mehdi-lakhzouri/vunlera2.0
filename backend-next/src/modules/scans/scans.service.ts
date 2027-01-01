import { createHash, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError, invalidField } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import {
  Paginated,
  type PaginationQueryDto,
} from '../../common/http/pagination';
import { USER_REF } from '../../common/http/user-ref';
import { AiServiceClient } from '../../core/ai-service/ai-service.client';
import { hasPermission } from '../../core/auth/access-control';
import { PrismaService } from '../../core/prisma/prisma.service';
import { FileStorage } from '../../core/storage/file-storage';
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
  ApiDescriptionDto,
  ScanDto,
  ScanListItemDto,
  ScanOptionsDto,
  ScanPreviewDto,
  ScanSearchItemDto,
} from './dto/scan.responses';
import { reportKey } from './report-file';

const SCANS = '/scans';
/** Thousands of alerts, or of operations, to check and to write. */
const IMPORT_TIMEOUT_MS = 15_000;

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

const parsed = (report: Buffer): unknown => {
  try {
    return JSON.parse(report.toString());
  } catch {
    throw invalidField('report', 'must be the JSON report of ZAP');
  }
};

const textOf = (file: Buffer): string => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(file);
  } catch {
    throw invalidField('file', 'must be a text file in UTF-8');
  }
};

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
    private readonly files: FileStorage,
  ) {}

  /** The add-ons of ZAP are for ADMIN, as in `ZapController`. */
  async options({ role }: Principal): Promise<ScanOptionsDto> {
    const options = await this.ai.call<ScanOptionsDto>(
      'GET',
      `${SCANS}/options`,
    );
    if (hasPermission(role, { zap: ['manage'] })) return options;
    return {
      ...options,
      types: options.types.map(({ blocker, ...type }) => ({
        ...type,
        blocker: blocker && { ...blocker, missingAddOns: [] },
      })),
    };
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
    const preview = await this.ai.call<ScanPreviewDto>(
      'POST',
      addressOf(place, '/preview'),
      { projectId, body: { ...body, scope: scopeOf(target) } },
    );
    const refusal = testingRefusal(target, project);
    if (!refusal) return preview;
    const field =
      refusal.code === ErrorCode.TARGET_SCOPE_NOT_APPROVED
        ? 'scope'
        : 'engagement';
    return {
      ...preview,
      issues: [{ field, message: refusal.message }, ...preview.issues],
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

  /** Python checks the rest: the configuration, the policy, the profile, and ZAP. */
  async start(actor: Principal, place: Place, id: string): Promise<ScanDto> {
    await this.access.assertCanWrite(actor, place.projectId);
    // The audit trail tells what was launched. A validated scan no longer changes.
    const {
      type,
      policyId,
      authProfileId,
      apiImport,
      configurationHash,
      autoAnalysis,
    } = await this.get(actor, place, id);
    // The analyses start in the name of this user.
    if (autoAnalysis && !hasPermission(actor.role, { aiAgent: ['execute'] })) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'You cannot start the analyses that follow this scan.',
        HttpStatus.FORBIDDEN,
      );
    }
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
      {
        type,
        policyId,
        authProfileId,
        configurationHash,
        autoAnalysis,
        ...redacted({ apiImport }),
      },
    );
  }

  /**
   * Runs nothing, so the testing period may be over. The file is kept as it was sent.
   * It is stored first: without it, nothing is imported.
   */
  async import(
    actor: Principal,
    place: Place,
    name: unknown,
    file: Buffer = Buffer.alloc(0),
  ): Promise<ScanDto> {
    await this.access.assertCanWrite(actor, place.projectId);
    const { name: targetName } = await findTarget(this.prisma, place);
    const report = parsed(file);
    const id = randomUUID();
    const reportFile = reportKey(place, targetName, id);
    const reportHash = createHash('sha256').update(file).digest('hex');
    await this.files.save(reportFile, file, 'application/json');
    try {
      return await this.change(
        actor,
        place,
        AuditAction.SCAN_IMPORTED,
        id,
        { method: 'POST', path: '/import', timeoutMs: IMPORT_TIMEOUT_MS },
        (target, project) => {
          const refusal = testingRefusal(target, project);
          if (refusal?.code === ErrorCode.TARGET_SCOPE_NOT_APPROVED) {
            throw refusal;
          }
          return { id, name, report, scope: scopeOf(target) };
        },
        { ...redacted({ name }), reportHash, reportFile },
      );
    } catch (err) {
      // The storage logs its own failure: the one of the scan is what matters here.
      await this.files.remove(reportFile).catch(() => undefined);
      throw err;
    }
  }

  /** The Python service reads it, and keeps it: a description may hold secrets. */
  async addApiDescription(
    actor: Principal,
    place: Place,
    format: unknown,
    file?: { buffer: Buffer; originalname: string },
  ): Promise<ApiDescriptionDto> {
    const { projectId, targetId } = place;
    await this.access.assertCanWrite(actor, projectId);
    await findTarget(this.prisma, place);
    if (!file) throw invalidField('file', 'is required');
    const { buffer, originalname: fileName } = file;
    const content = textOf(buffer);
    const id = randomUUID();
    const fileHash = createHash('sha256').update(buffer).digest('hex');
    return this.calls.audited(
      {
        action: AuditAction.SCAN_API_DESCRIPTION_ADDED,
        resourceType: 'scan_api_description',
        resourceId: id,
        projectId,
        metadata: { targetId, ...redacted({ format, fileName }), fileHash },
      },
      async (tx) => {
        await lockOpenTarget(tx, place);
        return this.ai.call<ApiDescriptionDto>(
          'POST',
          addressOf(place, '/api-descriptions'),
          {
            projectId,
            body: { id, format, fileName, content },
            timeoutMs: IMPORT_TIMEOUT_MS,
          },
        );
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
    {
      method,
      path,
      body,
      timeoutMs,
    }: {
      method: 'POST' | 'PATCH';
      path: string;
      body?: ForwardedBody;
      timeoutMs?: number;
    },
    authorise?: (target: Target, project: Project) => ForwardedBody,
    details?: ForwardedBody,
  ): Promise<ScanDto> {
    const { projectId } = place;
    await this.access.assertCanWrite(actor, projectId);
    return this.calls.audited(
      this.event(place, action, id, {
        ...details,
        ...(body && { changes: redacted(body) }),
      }),
      async (tx) => {
        const { target, project } = await lockOpenTarget(tx, place);
        return this.ai.call<ScanDto>(method, addressOf(place, path), {
          projectId,
          body: authorise?.(target, project) ?? body,
          timeoutMs,
        });
      },
    );
  }

  private event(
    { projectId, targetId }: Place,
    action: AuditAction,
    id: string,
    details?: ForwardedBody,
  ): AuditEvent {
    return {
      action,
      resourceType: 'scan',
      resourceId: id,
      projectId,
      metadata: { targetId, ...details },
    };
  }
}
