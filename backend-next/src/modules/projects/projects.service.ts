import { HttpStatus, Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError, invalidField } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { Paginated, toSkipTake } from '../../common/http/pagination';
import { isUniqueViolation } from '../../core/prisma/errors';
import { lockRow } from '../../core/prisma/lock';
import { PrismaService } from '../../core/prisma/prisma.service';
import { restore, softDelete } from '../../core/prisma/soft-delete';
import {
  GlobalRole,
  type Prisma,
  type Project,
  ProjectStatus,
  ProjectVisibility,
} from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { changesBetween } from '../audit/changes';
import { AuthProfilesCleanupService } from '../auth-profiles/auth-profiles-cleanup.service';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectAccessService } from '../project-access/project-access.service';
import { APPROVAL_WITHDRAWN } from '../targets/scope';
import type {
  CreateProjectDto,
  ListProjectsQueryDto,
  UpdateProjectDto,
} from './dto/project.requests';
import {
  PROJECT_DETAIL,
  type ProjectDto,
  type ProjectSummaryDto,
  summaryFor,
  toProjectDto,
  toProjectSummary,
} from './dto/project.responses';
import {
  ownerNotEligible,
  projectArchived,
  projectNameTaken,
  projectNotArchived,
  projectNotFound,
} from './projects.errors';
import { slugify } from './slug';

type Tx = Prisma.TransactionClient;
/** What allows the tests of a project. */
const AUTHORISATION_FIELDS = [
  'authorizationReference',
  'engagementStartsAt',
  'engagementEndsAt',
];
type Window = Pick<Project, 'engagementStartsAt' | 'engagementEndsAt'>;

const slugOf = (name: string): string => {
  const slug = slugify(name);
  if (slug) return slug;
  throw invalidField('name', 'name needs at least one letter or digit');
};

function assertWindow({ engagementStartsAt, engagementEndsAt }: Window): void {
  if (!engagementStartsAt && !engagementEndsAt) return;
  if (!engagementStartsAt || !engagementEndsAt) {
    throw invalidField(
      'engagementEndsAt',
      'engagementStartsAt and engagementEndsAt go together',
    );
  }
  if (engagementStartsAt >= engagementEndsAt) {
    throw invalidField(
      'engagementEndsAt',
      'engagementEndsAt must be after engagementStartsAt',
    );
  }
}

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly authProfiles: AuthProfilesCleanupService,
  ) {}

  async list(
    { userId, role }: Principal,
    query: ListProjectsQueryDto,
  ): Promise<Paginated<ProjectSummaryDto>> {
    const isAdmin = role === GlobalRole.ADMIN;
    if (query.deleted && !isAdmin) {
      throw new AppError(
        ErrorCode.FORBIDDEN,
        'Only an administrator can see deleted projects.',
        HttpStatus.FORBIDDEN,
      );
    }
    const where: Prisma.ProjectWhereInput = {
      deletedAt: query.deleted ? { not: null } : null,
      status: query.status,
      visibility: query.visibility,
      priority: query.priority,
      ownerId: query.ownerId,
      tags: query.tag ? { has: query.tag } : undefined,
      name: query.search
        ? { contains: query.search, mode: 'insensitive' }
        : undefined,
      OR: isAdmin
        ? undefined
        : [
            { visibility: ProjectVisibility.INTERNAL },
            { ownerId: userId },
            { members: { some: { userId, deletedAt: null } } },
          ],
    };
    const [rows, total] = await Promise.all([
      this.prisma.unscoped.project.findMany({
        where,
        select: summaryFor(userId),
        orderBy: [{ [query.sortBy]: query.sortOrder }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.unscoped.project.count({ where }),
    ]);
    const items = rows.map((row) => toProjectSummary(row, userId));
    return new Paginated(items, total, query);
  }

  async get(principal: Principal, id: string): Promise<ProjectDto> {
    const { memberRole } = await this.access.assertCanRead(principal, id);
    const project = await this.prisma.db.project.findUnique({
      where: { id },
      select: PROJECT_DETAIL,
    });
    if (!project) throw projectNotFound();
    return toProjectDto(project, principal.userId, memberRole);
  }

  async create(actor: Principal, dto: CreateProjectDto): Promise<ProjectDto> {
    assertWindow({
      engagementStartsAt: dto.engagementStartsAt ?? null,
      engagementEndsAt: dto.engagementEndsAt ?? null,
    });
    const ownerId = dto.ownerId ?? actor.userId;
    const id = await this.inTransaction(async (tx) => {
      await this.assertEligibleOwner(tx, ownerId);
      const project = await tx.project.create({
        data: {
          ...dto,
          slug: slugOf(dto.name),
          ownerId,
          createdById: actor.userId,
        },
      });
      await this.record(tx, AuditAction.PROJECT_CREATED, project, {
        status: project.status,
        visibility: project.visibility,
        ownerId,
      });
      if (ownerId !== actor.userId) {
        await this.notifyOwner(tx, actor, project, ownerId);
      }
      return project.id;
    });
    return this.get(actor, id);
  }

  async update(
    actor: Principal,
    id: string,
    dto: UpdateProjectDto,
  ): Promise<ProjectDto> {
    let newAuthorisation = false;
    await this.mutate(id, async (tx, project) => {
      if (project.status === ProjectStatus.ARCHIVED) throw projectArchived();
      assertWindow({ ...project, ...dto });
      const changes = changesBetween(project, { ...dto });
      if (Object.keys(changes).length === 0) return;
      // The slug follows the name, so that names stay unique.
      const slug = dto.name === undefined ? undefined : slugOf(dto.name);
      const updated = await tx.project.update({
        where: { id },
        data: { ...dto, slug, updatedById: actor.userId },
      });
      const approvalsWithdrawn = await this.withdrawApprovals(
        tx,
        actor,
        project,
        updated,
      );
      await this.record(tx, AuditAction.PROJECT_UPDATED, project, {
        changes,
        ...(approvalsWithdrawn && { approvalsWithdrawn }),
      });
      newAuthorisation = AUTHORISATION_FIELDS.some((field) => field in changes);
    });
    if (newAuthorisation) await this.authProfiles.cancelTests(id);
    return this.get(actor, id);
  }

  /** The previous owner keeps no access unless they are added as a member. */
  async transferOwnership(
    actor: Principal,
    id: string,
    ownerId: string,
  ): Promise<ProjectDto> {
    await this.mutate(id, async (tx, project) => {
      if (project.status === ProjectStatus.ARCHIVED) throw projectArchived();
      if (project.ownerId === ownerId) return;
      await this.assertEligibleOwner(tx, ownerId);
      await tx.project.update({
        where: { id },
        data: { ownerId, updatedById: actor.userId },
        select: { id: true },
      });
      // Ownership replaces the membership, if there was one.
      await tx.projectMember.updateMany({
        where: { projectId: id, userId: ownerId, deletedAt: null },
        data: softDelete(actor.userId),
      });
      await this.record(tx, AuditAction.PROJECT_OWNER_CHANGED, project, {
        changes: { ownerId: { from: project.ownerId, to: ownerId } },
      });
      await this.notifyOwner(tx, actor, project, ownerId);
    });
    return this.get(actor, id);
  }

  async archive(actor: Principal, id: string): Promise<ProjectDto> {
    await this.mutate(id, async (tx, project) => {
      if (project.status === ProjectStatus.ARCHIVED) throw projectArchived();
      await tx.project.update({
        where: { id },
        data: {
          status: ProjectStatus.ARCHIVED,
          archivedAt: new Date(),
          updatedById: actor.userId,
        },
        select: { id: true },
      });
      await this.record(tx, AuditAction.PROJECT_ARCHIVED, project, {
        previousStatus: project.status,
      });
      await this.notifyTeam(tx, actor, project, {
        type: NotificationType.PROJECT_ARCHIVED,
        title: 'Project archived',
        message: `"${project.name}" is archived and now read-only.`,
      });
    });
    await this.authProfiles.cancelTests(id);
    return this.get(actor, id);
  }

  async unarchive(actor: Principal, id: string): Promise<ProjectDto> {
    await this.mutate(id, async (tx, project) => {
      if (project.status !== ProjectStatus.ARCHIVED) throw projectNotArchived();
      await tx.project.update({
        where: { id },
        data: {
          status: ProjectStatus.ACTIVE,
          archivedAt: null,
          updatedById: actor.userId,
        },
        select: { id: true },
      });
      await this.record(tx, AuditAction.PROJECT_UNARCHIVED, project);
      await this.notifyTeam(tx, actor, project, {
        type: NotificationType.PROJECT_UNARCHIVED,
        title: 'Project active again',
        message: `"${project.name}" is no longer archived.`,
      });
    });
    return this.get(actor, id);
  }

  async softDelete(actor: Principal, id: string): Promise<void> {
    await this.mutate(id, async (tx, project) => {
      await tx.project.update({
        where: { id },
        data: softDelete(actor.userId),
        select: { id: true },
      });
      await this.record(tx, AuditAction.PROJECT_DELETED, project);
    });
    await this.authProfiles.cancelTests(id);
  }

  /** Comes back exactly as it was, members included. */
  async restore(actor: Principal, id: string): Promise<ProjectDto> {
    await this.mutate(
      id,
      async (tx, project) => {
        await tx.project.update({
          where: { id },
          data: { ...restore(), updatedById: actor.userId },
          select: { id: true },
        });
        await this.record(tx, AuditAction.PROJECT_RESTORED, project);
      },
      { deleted: true },
    );
    return this.get(actor, id);
  }

  /** Targets and all they hold, members and notifications go too. The audit trail stays. */
  async deletePermanently(id: string): Promise<void> {
    await this.inTransaction(async (tx) => {
      await lockRow(tx, 'projects', id);
      const project = await tx.project.findUnique({ where: { id } });
      if (!project) throw projectNotFound();
      if (!project.deletedAt) {
        throw new AppError(
          ErrorCode.NOT_SOFT_DELETED,
          'Only a deleted project can be permanently removed.',
          HttpStatus.CONFLICT,
        );
      }
      await tx.project.delete({ where: { id }, select: { id: true } });
      await this.record(tx, AuditAction.PROJECT_PERMANENTLY_DELETED, project, {
        slug: project.slug,
        ownerId: project.ownerId,
        authProfiles: await this.authProfiles.purge(id),
      });
    });
  }

  private mutate(
    id: string,
    work: (tx: Tx, project: Project) => Promise<void>,
    { deleted = false } = {},
  ): Promise<void> {
    return this.inTransaction(async (tx) => {
      await lockRow(tx, 'projects', id);
      const project = await tx.project.findUnique({ where: { id } });
      if (!project || (project.deletedAt !== null) !== deleted) {
        throw projectNotFound();
      }
      await work(tx, project);
    });
  }

  /**
   * The approval of a scope rests on the document and on the period of the project:
   * it ends with either of them, for deleted targets too.
   */
  private async withdrawApprovals(
    tx: Tx,
    actor: Principal,
    before: Project,
    project: Project,
  ): Promise<number> {
    const sameReference =
      project.authorizationReference === before.authorizationReference;
    if (sameReference && project.engagementStartsAt) return 0;
    const { count } = await tx.target.updateMany({
      where: { projectId: project.id, scopeApprovedRevision: { not: null } },
      data: APPROVAL_WITHDRAWN,
    });
    if (count > 0) {
      await this.notifyTeam(tx, actor, project, {
        type: NotificationType.TARGET_SCOPE_REVIEW_NEEDED,
        title: 'Scopes to approve again',
        message: `The authorisation of "${project.name}" changed.`,
      });
    }
    return count;
  }

  private async assertEligibleOwner(tx: Tx, userId: string): Promise<void> {
    await lockRow(tx, 'users', userId, 'SHARE');
    const user = await tx.user.findFirst({
      where: { id: userId, deletedAt: null, banned: false },
      select: { role: true },
    });
    if (!user || user.role === GlobalRole.VIEWER) throw ownerNotEligible();
  }

  private notifyOwner(
    tx: Tx,
    actor: Principal,
    { id, name }: Project,
    ownerId: string,
  ): Promise<void> {
    return this.notifications.create(
      {
        type: NotificationType.PROJECT_OWNERSHIP_RECEIVED,
        recipientId: ownerId,
        actorId: actor.userId,
        projectId: id,
        title: 'You own a project',
        message: `You are now the owner of "${name}".`,
        entityType: 'project',
        entityId: id,
      },
      tx,
    );
  }

  private async notifyTeam(
    tx: Tx,
    actor: Principal,
    { id, ownerId }: Project,
    content: { type: NotificationType; title: string; message: string },
  ): Promise<void> {
    const members = await tx.projectMember.findMany({
      where: { projectId: id, deletedAt: null },
      select: { userId: true },
    });
    const recipients = [ownerId, ...members.map(({ userId }) => userId)];
    await this.notifications.createMany(
      recipients
        .filter((recipientId) => recipientId !== actor.userId)
        .map((recipientId) => ({
          ...content,
          recipientId,
          actorId: actor.userId,
          projectId: id,
          entityType: 'project',
          entityId: id,
        })),
      tx,
    );
  }

  private record(
    tx: Tx,
    action: AuditAction,
    { id, name }: Pick<Project, 'id' | 'name'>,
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        resourceType: 'project',
        resourceId: id,
        projectId: id,
        metadata: { name, ...metadata },
      },
      tx,
    );
  }

  private async inTransaction<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
    try {
      return await this.prisma.unscoped.$transaction(work);
    } catch (error) {
      // Index projects_slug_active_key.
      throw isUniqueViolation(error) ? projectNameTaken() : error;
    }
  }
}
