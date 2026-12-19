import { Injectable } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { Paginated, toSkipTake } from '../../common/http/pagination';
import { AuthService } from '../../core/auth/auth.service';
import { lockRow } from '../../core/prisma/lock';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  GlobalRole,
  type Prisma,
  ProjectRole,
  type User,
} from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { changesBetween } from '../audit/changes';
import {
  NotificationsService,
  NotificationType,
} from '../notifications/notifications.service';
import type {
  ListUsersQueryDto,
  SuspendUserDto,
  UpdateProfileDto,
} from './dto/user.requests';
import {
  PROFILE_VIEW,
  type ProfileDto,
  toProfile,
  toUser,
  toUserSummary,
  USER_DETAIL,
  USER_SUMMARY,
  type UserDto,
  type UserSummaryDto,
} from './dto/user.responses';
import { isSuspended, whereUserStatus } from './user-status';
import {
  cannotModifySelf,
  translateUserError,
  userAlreadySuspended,
  userNotFound,
  userNotSuspended,
  userOwnsProjects,
} from './users.errors';

type Tx = Prisma.TransactionClient;

/**
 * Reads and reversible changes. Each change, its audit entry and its
 * notification share one transaction; sessions end once it is committed.
 * Deletion is in UserLifecycleService.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async list(query: ListUsersQueryDto): Promise<Paginated<UserSummaryDto>> {
    const filters: Prisma.UserWhereInput[] = [whereUserStatus(query.status)];
    if (query.search) {
      const contains = { contains: query.search, mode: 'insensitive' as const };
      filters.push({ OR: [{ name: contains }, { email: contains }] });
    }
    if (query.mfaEnabled !== undefined) {
      const enrolled: Prisma.UserWhereInput = {
        OR: [{ twoFactorEnabled: true }, { passkeys: { some: {} } }],
      };
      filters.push(query.mfaEnabled ? enrolled : { NOT: enrolled });
    }
    const where = { role: query.role, AND: filters };
    const order =
      query.sortBy === 'lastLoginAt'
        ? { sort: query.sortOrder, nulls: 'last' as const }
        : query.sortOrder;
    const [rows, total] = await Promise.all([
      this.prisma.unscoped.user.findMany({
        where,
        select: USER_SUMMARY,
        orderBy: [{ [query.sortBy]: order }, { id: 'asc' }],
        ...toSkipTake(query),
      }),
      this.prisma.unscoped.user.count({ where }),
    ]);
    return new Paginated(rows.map(toUserSummary), total, query);
  }

  /** Deleted accounts included: an ADMIN needs them to decide on a restore. */
  async get(id: string): Promise<UserDto> {
    const user = await this.prisma.unscoped.user.findUnique({
      where: { id },
      select: USER_DETAIL,
    });
    if (!user) throw userNotFound();
    return toUser(user);
  }

  async profile(id: string): Promise<ProfileDto> {
    const user = await this.prisma.db.user.findUnique({
      where: { id },
      select: PROFILE_VIEW,
    });
    if (!user) throw userNotFound();
    return toProfile(user);
  }

  async updateProfile(id: string, dto: UpdateProfileDto): Promise<void> {
    await this.mutate(id, async (tx, user) => {
      const changes = changesBetween(user, { ...dto });
      if (Object.keys(changes).length === 0) return;
      const { firstName, lastName } = { ...user, ...withoutUndefined(dto) };
      await this.auth.updateUser(tx, id, {
        ...withoutUndefined(dto),
        name:
          dto.firstName === undefined && dto.lastName === undefined
            ? user.name
            : [firstName, lastName].filter(Boolean).join(' '),
      });
      await this.record(tx, AuditAction.ACCOUNT_UPDATED, id, { changes });
    });
  }

  async changeRole(
    actor: Principal,
    id: string,
    role: GlobalRole,
  ): Promise<UserDto> {
    if (actor.userId === id) throw cannotModifySelf();
    await this.mutate(id, async (tx, user) => {
      if (user.role === role) return;
      if (role === GlobalRole.VIEWER) await this.limitToViewer(tx, id);
      await this.auth.updateUser(tx, id, { role });
      await this.record(tx, AuditAction.ROLE_CHANGED, id, {
        changes: { role: { from: user.role, to: role } },
      });
      await this.notify(tx, actor, id, {
        type: NotificationType.ROLE_CHANGED,
        title: 'Your role changed',
        message: `You are now ${role}. Sign in again to continue.`,
      });
      return () => this.auth.revokeUserSessions(id);
    });
    return this.get(id);
  }

  async suspend(
    actor: Principal,
    id: string,
    { reason, expiresAt = null }: SuspendUserDto,
  ): Promise<UserDto> {
    if (actor.userId === id) throw cannotModifySelf();
    await this.mutate(id, async (tx, user) => {
      if (isSuspended(user)) throw userAlreadySuspended();
      await this.auth.updateUser(tx, id, {
        banned: true,
        banReason: reason,
        banExpires: expiresAt,
      });
      await this.record(tx, AuditAction.ACCOUNT_SUSPENDED, id, {
        reason,
        expiresAt,
      });
      return () => this.auth.revokeUserSessions(id);
    });
    return this.get(id);
  }

  async reactivate(actor: Principal, id: string): Promise<UserDto> {
    await this.mutate(id, async (tx, user) => {
      if (!isSuspended(user)) throw userNotSuspended();
      await this.auth.updateUser(tx, id, {
        banned: false,
        banReason: null,
        banExpires: null,
      });
      await this.record(tx, AuditAction.ACCOUNT_REACTIVATED, id);
      await this.notify(tx, actor, id, {
        type: NotificationType.ACCOUNT_REACTIVATED,
        title: 'Account active again',
        message: 'Your account is no longer suspended.',
      });
    });
    return this.get(id);
  }

  /** Account recovery: the link goes to the owner of the account only. */
  async sendPasswordReset(id: string): Promise<void> {
    const user = await this.prisma.db.user.findUnique({ where: { id } });
    if (!user) throw userNotFound();
    if (isSuspended(user)) throw userAlreadySuspended();
    await this.record(
      this.prisma.unscoped,
      AuditAction.PASSWORD_RESET_REQUESTED,
      id,
    );
    await this.auth.sendPasswordReset(user.email);
  }

  /**
   * A global VIEWER owns no project and is never PENTESTER in one. Their
   * memberships follow; ownership is for an ADMIN to reassign.
   */
  private async limitToViewer(tx: Tx, userId: string): Promise<void> {
    const owned = await tx.project.count({
      where: { ownerId: userId, deletedAt: null },
    });
    if (owned > 0) throw userOwnsProjects();

    const lowered = await tx.projectMember.updateManyAndReturn({
      where: { userId, role: ProjectRole.PENTESTER, deletedAt: null },
      data: { role: ProjectRole.VIEWER },
      select: { projectId: true },
    });
    for (const { projectId } of lowered) {
      await this.audit.record(
        {
          action: AuditAction.PROJECT_MEMBER_ROLE_CHANGED,
          resourceType: 'project',
          resourceId: projectId,
          projectId,
          targetUserId: userId,
          metadata: {
            changes: {
              role: { from: ProjectRole.PENTESTER, to: ProjectRole.VIEWER },
            },
            reason: AuditAction.ROLE_CHANGED,
          },
        },
        tx,
      );
    }
  }

  /** `work` may return what is left to do once the change is committed. */
  private async mutate(
    id: string,
    work: (tx: Tx, user: User) => Promise<(() => Promise<void>) | void>,
  ): Promise<void> {
    let committed: (() => Promise<void>) | void;
    try {
      committed = await this.prisma.unscoped.$transaction(async (tx) => {
        await lockRow(tx, 'users', id);
        const user = await tx.user.findFirst({
          where: { id, deletedAt: null },
        });
        if (!user) throw userNotFound();
        return work(tx, user);
      });
    } catch (error) {
      throw translateUserError(error);
    }
    await committed?.();
  }

  private record(
    tx: Pick<Tx, 'auditLog'>,
    action: AuditAction,
    userId: string,
    metadata?: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        resourceType: 'user',
        resourceId: userId,
        targetUserId: userId,
        metadata,
      },
      tx,
    );
  }

  private notify(
    tx: Tx,
    actor: Principal,
    recipientId: string,
    content: { type: NotificationType; title: string; message: string },
  ): Promise<void> {
    return this.notifications.create(
      {
        ...content,
        recipientId,
        actorId: actor.userId,
        entityType: 'user',
        entityId: recipientId,
      },
      tx,
    );
  }
}

/** Validated DTOs carry their omitted properties as undefined. */
const withoutUndefined = <T extends object>(value: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(value).filter(([, field]) => field !== undefined),
  ) as Partial<T>;
