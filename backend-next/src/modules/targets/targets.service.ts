import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { Paginated, toSkipTake } from '../../common/http/pagination';
import { lockRow } from '../../core/prisma/lock';
import { PrismaService } from '../../core/prisma/prisma.service';
import { restore, softDelete } from '../../core/prisma/soft-delete';
import {
  GlobalRole,
  type Prisma,
  type Project,
  ProjectRole,
  ProjectStatus,
  type Target,
} from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { changesBetween } from '../audit/changes';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectAccessService } from '../project-access/project-access.service';
import { EngagementStatus, engagementStatus } from '../projects/engagement';
import { projectArchived, projectNotFound } from '../projects/projects.errors';
import { TargetScopeStatus, TargetStatus } from './dto/target.enums';
import type {
  CreateTargetDto,
  ListTargetsQueryDto,
  UpdateTargetDto,
} from './dto/target.requests';
import {
  TARGET_DETAIL,
  TARGET_SUMMARY,
  type TargetDto,
  type TargetSummaryDto,
  toTargetDto,
  toTargetSummary,
} from './dto/target.responses';
import { APPROVAL_WITHDRAWN, resolveScope } from './scope';
import {
  approvalNotAllowed,
  authorizationIncomplete,
  type MissingAuthorization,
  scopeChanged,
  targetArchived,
  targetExists,
  targetNotArchived,
  targetNotFound,
} from './targets.errors';

type Tx = Prisma.TransactionClient;
type Work = (tx: Tx, target: Target, project: Project) => Promise<void>;

/** What an approval is about. Changing one of them asks for another. */
const APPROVED_FIELDS = [
  'baseUrl',
  'environment',
  'allowedOrigins',
  'includePaths',
  'excludePaths',
];

const isSet = (wanted: boolean) => (wanted ? { not: null } : null);

function missingAuthorization(project: Project): MissingAuthorization[] {
  const reasons: MissingAuthorization[] = [];
  if (!project.authorizationReference) {
    reasons.push('AUTHORIZATION_REFERENCE_MISSING');
  }
  const period = engagementStatus(project);
  if (period === EngagementStatus.NOT_SET) {
    reasons.push('ENGAGEMENT_PERIOD_MISSING');
  }
  if (period === EngagementStatus.CLOSED) {
    reasons.push('ENGAGEMENT_PERIOD_OVER');
  }
  return reasons;
}

/**
 * The applications that a project may test, and the approval of their scope. Every
 * change locks the project, so the targets of one project change one at a time.
 */
@Injectable()
export class TargetsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(
    principal: Principal,
    projectId: string,
    query: ListTargetsQueryDto,
  ): Promise<Paginated<TargetSummaryDto>> {
    await this.access.assertCanRead(principal, projectId);
    if (query.deleted && principal.role !== GlobalRole.ADMIN) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'Only an administrator can see deleted targets.',
        HttpStatus.FORBIDDEN,
      );
    }
    const contains = { contains: query.search, mode: 'insensitive' } as const;
    const where: Prisma.TargetWhereInput = {
      projectId,
      deletedAt: isSet(query.deleted),
      environment: query.environment,
      archivedAt: query.status && isSet(query.status === TargetStatus.ARCHIVED),
      scopeApprovedAt:
        query.scopeStatus &&
        isSet(query.scopeStatus === TargetScopeStatus.APPROVED),
      OR: query.search
        ? [{ name: contains }, { baseUrl: contains }]
        : undefined,
    };
    const [rows, total] = await Promise.all([
      this.prisma.unscoped.target.findMany({
        where,
        select: TARGET_SUMMARY,
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.unscoped.target.count({ where }),
    ]);
    return new Paginated(rows.map(toTargetSummary), total, query);
  }

  async get(
    principal: Principal,
    projectId: string,
    id: string,
  ): Promise<TargetDto> {
    await this.access.assertCanRead(principal, projectId);
    const target = await this.prisma.db.target.findUnique({
      where: { id, projectId },
      select: TARGET_DETAIL,
    });
    if (!target) throw targetNotFound();
    return toTargetDto(target);
  }

  async create(
    actor: Principal,
    projectId: string,
    { scope, baseUrl, ...fields }: CreateTargetDto,
  ): Promise<TargetDto> {
    const data = { ...fields, ...resolveScope(baseUrl, scope) };
    await this.access.assertCanWrite(actor, projectId);
    const id = await this.prisma.unscoped.$transaction(async (tx) => {
      const project = await this.lockProject(tx, projectId);
      await this.assertUnique(tx, { projectId, ...data });
      const target = await tx.target.create({
        data: {
          ...data,
          projectId,
          createdById: actor.userId,
          updatedById: actor.userId,
        },
      });
      await this.record(tx, AuditAction.TARGET_CREATED, target, { ...data });
      await this.askForReview(tx, actor, target, project);
      return target.id;
    });
    return this.get(actor, projectId, id);
  }

  async update(
    actor: Principal,
    projectId: string,
    id: string,
    { scope, baseUrl, ...fields }: UpdateTargetDto,
  ): Promise<TargetDto> {
    await this.mutate(actor, projectId, id, async (tx, target, project) => {
      if (target.archivedAt) throw targetArchived();
      const data = {
        ...fields,
        ...resolveScope(baseUrl ?? target.baseUrl, scope ?? target),
      };
      const changes = changesBetween({ ...target }, data);
      if (Object.keys(changes).length === 0) return;

      const needsApproval = APPROVED_FIELDS.some((field) => field in changes);
      const approvalWithdrawn =
        needsApproval && target.scopeApprovedAt !== null;
      await this.assertUnique(tx, {
        ...target,
        ...data,
        name: data.name ?? target.name,
      });
      const updated = await tx.target.update({
        where: { id },
        data: {
          ...data,
          updatedById: actor.userId,
          ...(needsApproval && {
            ...APPROVAL_WITHDRAWN,
            scopeRevision: { increment: 1 },
          }),
        },
      });
      await this.record(tx, AuditAction.TARGET_UPDATED, updated, {
        changes,
        scopeRevision: updated.scopeRevision,
        approvalWithdrawn,
      });
      if (needsApproval) {
        await this.askForReview(tx, actor, updated, project, approvalWithdrawn);
      }
    });
    return this.get(actor, projectId, id);
  }

  /** The owner may approve their own work: that was decided with the product. */
  async approveScope(
    actor: Principal,
    projectId: string,
    id: string,
    scopeRevision: number,
  ): Promise<TargetDto> {
    await this.mutate(actor, projectId, id, async (tx, target, project) => {
      if (actor.role !== GlobalRole.ADMIN && project.ownerId !== actor.userId) {
        throw approvalNotAllowed();
      }
      if (target.archivedAt) throw targetArchived();
      if (target.scopeRevision !== scopeRevision) {
        throw scopeChanged(target.scopeRevision);
      }
      if (target.scopeApprovedAt) return;
      const reasons = missingAuthorization(project);
      if (reasons.length > 0) throw authorizationIncomplete(reasons);

      await tx.target.update({
        where: { id },
        data: {
          scopeApprovedRevision: scopeRevision,
          scopeApprovedAt: new Date(),
          scopeApprovedById: actor.userId,
        },
        select: { id: true },
      });
      // The scope itself is only kept here once it changes.
      await this.record(tx, AuditAction.TARGET_SCOPE_APPROVED, target, {
        scopeRevision,
        baseUrl: target.baseUrl,
        environment: target.environment,
        allowedOrigins: target.allowedOrigins,
        includePaths: target.includePaths,
        excludePaths: target.excludePaths,
        // A key with "authorization" in it would be redacted.
        reference: project.authorizationReference,
      });
      await this.notify(tx, actor, target, await this.team(tx, project), {
        type: NotificationType.TARGET_SCOPE_APPROVED,
        title: 'Scope approved',
        message: `The scope of "${target.name}" is approved.`,
      });
    });
    return this.get(actor, projectId, id);
  }

  async archive(
    actor: Principal,
    projectId: string,
    id: string,
  ): Promise<TargetDto> {
    await this.mutate(actor, projectId, id, async (tx, target) => {
      if (target.archivedAt) throw targetArchived();
      await this.move(tx, actor, target, AuditAction.TARGET_ARCHIVED, {
        archivedAt: new Date(),
      });
    });
    return this.get(actor, projectId, id);
  }

  async unarchive(
    actor: Principal,
    projectId: string,
    id: string,
  ): Promise<TargetDto> {
    await this.mutate(actor, projectId, id, async (tx, target) => {
      if (!target.archivedAt) throw targetNotArchived();
      await this.move(tx, actor, target, AuditAction.TARGET_UNARCHIVED, {
        archivedAt: null,
      });
    });
    return this.get(actor, projectId, id);
  }

  async softDelete(
    actor: Principal,
    projectId: string,
    id: string,
  ): Promise<void> {
    await this.mutate(actor, projectId, id, (tx, target) =>
      this.move(
        tx,
        actor,
        target,
        AuditAction.TARGET_DELETED,
        softDelete(actor.userId),
      ),
    );
  }

  async restore(
    actor: Principal,
    projectId: string,
    id: string,
  ): Promise<TargetDto> {
    await this.mutate(
      actor,
      projectId,
      id,
      async (tx, target) => {
        await this.assertUnique(tx, target);
        await this.move(
          tx,
          actor,
          target,
          AuditAction.TARGET_RESTORED,
          restore(),
        );
      },
      { deletedAt: { not: null } },
    );
    return this.get(actor, projectId, id);
  }

  async deletePermanently(
    actor: Principal,
    projectId: string,
    id: string,
  ): Promise<void> {
    await this.mutate(
      actor,
      projectId,
      id,
      async (tx, target) => {
        if (!target.deletedAt) {
          throw new AppError(
            ErrorCode.NOT_SOFT_DELETED,
            'Only a deleted target can be permanently removed.',
            HttpStatus.CONFLICT,
          );
        }
        await tx.target.delete({ where: { id }, select: { id: true } });
        await this.record(tx, AuditAction.TARGET_PERMANENTLY_DELETED, target, {
          baseUrl: target.baseUrl,
        });
      },
      {},
    );
  }

  /** `found` narrows the search, by default to the targets that are not deleted. */
  private async mutate(
    actor: Principal,
    projectId: string,
    id: string,
    work: Work,
    found: Prisma.TargetWhereInput = { deletedAt: null },
  ): Promise<void> {
    await this.access.assertCanWrite(actor, projectId);
    await this.prisma.unscoped.$transaction(async (tx) => {
      const project = await this.lockProject(tx, projectId);
      const target = await tx.target.findFirst({
        where: { ...found, id, projectId },
      });
      if (!target) throw targetNotFound();
      await work(tx, target, project);
    });
  }

  /** Reads it again: it may have been archived or deleted since the access check. */
  private async lockProject(tx: Tx, id: string): Promise<Project> {
    await lockRow(tx, 'projects', id);
    const project = await tx.project.findFirst({
      where: { id, deletedAt: null },
    });
    if (!project) throw projectNotFound();
    if (project.status === ProjectStatus.ARCHIVED) throw projectArchived();
    return project;
  }

  /** The lock makes it reliable. The two partial unique indexes back it up. */
  private async assertUnique(
    tx: Tx,
    target: Pick<Target, 'projectId' | 'name' | 'baseUrl'> & { id?: string },
  ): Promise<void> {
    const [other] = await tx.$queryRaw<{ sameUrl: boolean }[]>`
      SELECT base_url = ${target.baseUrl} AS "sameUrl"
      FROM targets
      WHERE project_id = ${target.projectId}::uuid
        AND deleted_at IS NULL
        AND id IS DISTINCT FROM ${target.id ?? null}::uuid
        AND (base_url = ${target.baseUrl} OR lower(name) = lower(${target.name}))
      LIMIT 1`;
    if (other) throw targetExists(other.sameUrl ? 'baseUrl' : 'name');
  }

  private async move(
    tx: Tx,
    actor: Principal,
    target: Target,
    action: AuditAction,
    data: Prisma.TargetUncheckedUpdateInput,
  ): Promise<void> {
    await tx.target.update({
      where: { id: target.id },
      data: { ...data, updatedById: actor.userId },
      select: { id: true },
    });
    await this.record(tx, action, target);
  }

  /** The owner decides. The team only has to know that an approval is gone. */
  private async askForReview(
    tx: Tx,
    actor: Principal,
    target: Target,
    project: Project,
    approvalWithdrawn = false,
  ): Promise<void> {
    const recipients = approvalWithdrawn
      ? await this.team(tx, project)
      : [project.ownerId];
    await this.notify(tx, actor, target, recipients, {
      type: NotificationType.TARGET_SCOPE_REVIEW_NEEDED,
      title: approvalWithdrawn ? 'Scope to approve again' : 'Scope to approve',
      message: `The scope of "${target.name}" waits for an approval.`,
    });
  }

  /** Those who work on the project: its owner and its PENTESTER members. */
  private async team(tx: Tx, project: Project): Promise<string[]> {
    const members = await tx.projectMember.findMany({
      where: {
        projectId: project.id,
        role: ProjectRole.PENTESTER,
        deletedAt: null,
      },
      select: { userId: true },
    });
    return [project.ownerId, ...members.map(({ userId }) => userId)];
  }

  private notify(
    tx: Tx,
    actor: Principal,
    { id, projectId }: Target,
    recipients: string[],
    content: { type: NotificationType; title: string; message: string },
  ): Promise<void> {
    return this.notifications.createMany(
      recipients
        .filter((recipientId) => recipientId !== actor.userId)
        .map((recipientId) => ({
          ...content,
          recipientId,
          actorId: actor.userId,
          projectId,
          entityType: 'target',
          entityId: id,
        })),
      tx,
    );
  }

  private record(
    tx: Tx,
    action: AuditAction,
    { id, projectId, name }: Target,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        resourceType: 'target',
        resourceId: id,
        projectId,
        metadata: { name, ...metadata },
      },
      tx,
    );
  }
}
