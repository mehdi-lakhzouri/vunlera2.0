import { Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { Paginated, toSkipTake } from '../../common/http/pagination';
import { isUniqueViolation } from '../../core/prisma/errors';
import { lockRow } from '../../core/prisma/lock';
import { PrismaService } from '../../core/prisma/prisma.service';
import { softDelete } from '../../core/prisma/soft-delete';
import {
  type Prisma,
  type Project,
  ProjectRole,
  ProjectStatus,
} from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { type AuditEvent, AuditService } from '../audit/audit.service';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectAccessService } from '../project-access/project-access.service';
import type { ListMembersQueryDto, NewMemberDto } from './dto/project.requests';
import { MEMBER_VIEW, type ProjectMemberDto } from './dto/project.responses';
import {
  alreadyHasAccess,
  assertProjectRoleFits,
  memberNotFound,
  projectArchived,
  projectNotFound,
  userNotAssignable,
} from './projects.errors';

type Tx = Prisma.TransactionClient;

export interface Membership {
  project: Pick<Project, 'id' | 'name'>;
  userId: string;
  role: ProjectRole;
  addedById: string;
  /** Defaults to the caller. Set when there is no session yet. */
  auditActor?: AuditEvent['actor'];
}

@Injectable()
export class ProjectMembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: ProjectAccessService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(
    principal: Principal,
    projectId: string,
    query: ListMembersQueryDto,
  ): Promise<Paginated<ProjectMemberDto>> {
    await this.access.assertCanRead(principal, projectId);
    const contains = query.search && {
      contains: query.search,
      mode: 'insensitive' as const,
    };
    const where: Prisma.ProjectMemberWhereInput = {
      projectId,
      role: query.role,
      user: {
        deletedAt: null,
        ...(contains && { OR: [{ name: contains }, { email: contains }] }),
      },
    };
    const [items, total] = await Promise.all([
      this.prisma.db.projectMember.findMany({
        where,
        select: MEMBER_VIEW,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.db.projectMember.count({ where }),
    ]);
    return new Paginated(items, total, query);
  }

  /** All or nothing: one refused user cancels the whole request. */
  async add(
    actor: Principal,
    projectId: string,
    members: NewMemberDto[],
  ): Promise<ProjectMemberDto[]> {
    const userIds = members.map(({ userId }) => userId);
    await this.mutate(projectId, async (tx, project) => {
      // Same order for every request, or two of them could deadlock.
      const ordered = [...members].sort((a, b) =>
        a.userId.localeCompare(b.userId),
      );
      for (const { userId, role } of ordered) {
        await lockRow(tx, 'users', userId, 'SHARE');
        const user = await tx.user.findFirst({
          where: { id: userId, deletedAt: null, banned: false },
          select: { role: true },
        });
        if (!user) throw userNotAssignable(userId);
        if (project.ownerId === userId) throw alreadyHasAccess(userId);
        assertProjectRoleFits(user.role, role);
        await this.insert(tx, {
          project,
          userId,
          role,
          addedById: actor.userId,
        });
      }
    });
    return this.prisma.db.projectMember.findMany({
      where: { projectId, userId: { in: userIds } },
      select: MEMBER_VIEW,
      orderBy: { user: { name: 'asc' } },
    });
  }

  /** Writes the membership with its audit entry and its notification. */
  async insert(
    tx: Tx,
    { project, userId, role, addedById, auditActor }: Membership,
  ): Promise<void> {
    await tx.projectMember.create({
      data: { projectId: project.id, userId, role, addedById },
      select: { id: true },
    });
    await this.audit.record(
      {
        action: AuditAction.PROJECT_MEMBER_ADDED,
        actor: auditActor,
        resourceType: 'project',
        resourceId: project.id,
        projectId: project.id,
        targetUserId: userId,
        metadata: { role, addedById },
      },
      tx,
    );
    await this.notify(tx, project, userId, addedById, {
      type: NotificationType.PROJECT_MEMBER_ADDED,
      title: 'Added to a project',
      message: `You joined "${project.name}" as ${role}.`,
    });
  }

  async changeRole(
    actor: Principal,
    projectId: string,
    userId: string,
    role: ProjectRole,
  ): Promise<ProjectMemberDto> {
    await this.mutate(projectId, async (tx, project) => {
      await lockRow(tx, 'users', userId, 'SHARE');
      const member = await this.findMember(tx, projectId, userId);
      if (member.role === role) return;
      assertProjectRoleFits(member.user.role, role);
      await tx.projectMember.update({
        where: { id: member.id },
        data: { role },
        select: { id: true },
      });
      await this.record(tx, AuditAction.PROJECT_MEMBER_ROLE_CHANGED, {
        projectId,
        userId,
        metadata: { changes: { role: { from: member.role, to: role } } },
      });
      await this.notify(tx, project, userId, actor.userId, {
        type: NotificationType.PROJECT_MEMBER_ROLE_CHANGED,
        title: 'Project role changed',
        message: `You are now ${role} in "${project.name}".`,
      });
    });
    return this.prisma.db.projectMember.findFirstOrThrow({
      where: { projectId, userId },
      select: MEMBER_VIEW,
    });
  }

  async remove(
    actor: Principal,
    projectId: string,
    userId: string,
  ): Promise<void> {
    await this.mutate(projectId, async (tx, project) => {
      const member = await this.findMember(tx, projectId, userId);
      await tx.projectMember.update({
        where: { id: member.id },
        data: softDelete(actor.userId),
        select: { id: true },
      });
      await this.record(tx, AuditAction.PROJECT_MEMBER_REMOVED, {
        projectId,
        userId,
        metadata: { role: member.role },
      });
      await this.notify(tx, project, userId, actor.userId, {
        type: NotificationType.PROJECT_MEMBER_REMOVED,
        title: 'Removed from a project',
        message: `You no longer have access to "${project.name}".`,
      });
    });
  }

  private async findMember(tx: Tx, projectId: string, userId: string) {
    const member = await tx.projectMember.findFirst({
      where: { projectId, userId, deletedAt: null },
      select: { id: true, role: true, user: { select: { role: true } } },
    });
    if (!member) throw memberNotFound();
    return member;
  }

  /** The project row is locked: no archive or transfer can interleave. */
  private async mutate(
    projectId: string,
    work: (tx: Tx, project: Project) => Promise<void>,
  ): Promise<void> {
    try {
      await this.prisma.unscoped.$transaction(async (tx) => {
        await lockRow(tx, 'projects', projectId);
        const project = await tx.project.findFirst({
          where: { id: projectId, deletedAt: null },
        });
        if (!project) throw projectNotFound();
        if (project.status === ProjectStatus.ARCHIVED) throw projectArchived();
        await work(tx, project);
      });
    } catch (error) {
      // Index project_members_active_key.
      throw isUniqueViolation(error) ? alreadyHasAccess() : error;
    }
  }

  private record(
    tx: Tx,
    action: AuditAction,
    {
      projectId,
      userId,
      metadata,
    }: {
      projectId: string;
      userId: string;
      metadata: Record<string, unknown>;
    },
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        resourceType: 'project',
        resourceId: projectId,
        projectId,
        targetUserId: userId,
        metadata,
      },
      tx,
    );
  }

  private notify(
    tx: Tx,
    { id }: Pick<Project, 'id'>,
    recipientId: string,
    actorId: string,
    content: { type: NotificationType; title: string; message: string },
  ): Promise<void> {
    return this.notifications.create(
      {
        ...content,
        recipientId,
        actorId,
        projectId: id,
        entityType: 'project',
        entityId: id,
      },
      tx,
    );
  }
}
