import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import type { Principal } from '../../common/context/request-context';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { Paginated, toSkipTake } from '../../common/http/pagination';
import { AppConfig } from '../../config/app-config';
import { formatMailDate } from '../../core/mail/mail-templates';
import { MailService } from '../../core/mail/mail.service';
import { isUniqueViolation } from '../../core/prisma/errors';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  AuditOutcome,
  InvitationStatus,
  type Prisma,
  ProjectStatus,
} from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { NotificationType } from '../notifications/notification-types';
import { NotificationsService } from '../notifications/notifications.service';
import type {
  CreateInvitationDto,
  ListInvitationsQueryDto,
} from './dto/invitation.requests';
import {
  type BulkInvitationResultDto,
  type BulkInvitationsDto,
  INVITATION_VIEW,
  type InvitationDto,
  type InvitationRow,
  toInvitationDto,
} from './dto/invitation.responses';
import {
  assertProjectRoleFits,
  projectArchived,
  projectNotFound,
} from '../projects/projects.errors';
import { whereStatus } from './invitation-status';
import { createInvitationToken } from './invitation-token';
import {
  ACCEPT_INVITATION_PATH,
  INVITATION_TTL_HOURS,
  RESEND_COOLDOWN_SECONDS,
} from './invitations.constants';
import {
  invitationAlreadyPending,
  invitationClosed,
  invitationNotFound,
  userAlreadyExists,
} from './invitations.errors';

type Actor = Pick<Principal, 'userId' | 'name'>;

/** Neither used nor revoked. EXPIRED ones can be resent, hence reopened. */
const REOPENABLE: InvitationStatus[] = [
  InvitationStatus.PENDING,
  InvitationStatus.EXPIRED,
];

const expiryFrom = (now: Date): Date =>
  new Date(now.getTime() + INVITATION_TTL_HOURS * 3_600_000);

/** The ADMIN side: issue, list, resend and revoke. */
@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);
  private readonly acceptUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly mail: MailService,
    config: AppConfig,
  ) {
    this.acceptUrl =
      config.get('FRONTEND_URL', { infer: true }) + ACCEPT_INVITATION_PATH;
  }

  async list(
    query: ListInvitationsQueryDto,
  ): Promise<Paginated<InvitationDto>> {
    const where: Prisma.UserInvitationWhereInput = {
      ...whereStatus(query.status),
      role: query.role,
      projectId: query.projectId,
      email: query.search
        ? { contains: query.search, mode: 'insensitive' }
        : undefined,
    };
    const [rows, total] = await Promise.all([
      this.prisma.db.userInvitation.findMany({
        where,
        select: INVITATION_VIEW,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toSkipTake(query),
      }),
      this.prisma.db.userInvitation.count({ where }),
    ]);
    return new Paginated(rows.map(toInvitationDto), total, query);
  }

  async get(id: string): Promise<InvitationDto> {
    return toInvitationDto(await this.find(id));
  }

  async create(
    actor: Actor,
    { email, role, projectId, projectRole }: CreateInvitationDto,
  ): Promise<InvitationDto> {
    assertProjectRoleFits(role, projectRole);
    await this.assertNoAccount(email);
    if (projectId) await this.assertProjectOpen(projectId);

    const now = new Date();
    const { token, tokenHash } = createInvitationToken();
    const invitation = await this.inTransaction(async (tx) => {
      // An expired invitation must not block a new one for the same address.
      await tx.userInvitation.updateMany({
        where: {
          email,
          status: InvitationStatus.PENDING,
          expiresAt: { lte: now },
        },
        data: { status: InvitationStatus.EXPIRED },
      });
      const created = await tx.userInvitation.create({
        data: {
          email,
          role,
          projectId,
          projectRole,
          tokenHash,
          invitedById: actor.userId,
          expiresAt: expiryFrom(now),
          lastSentAt: now,
          sendCount: 1,
        },
        select: INVITATION_VIEW,
      });
      await this.record(tx, AuditAction.INVITATION_CREATED, created);
      return created;
    });
    void this.deliver(invitation, token, actor);
    return toInvitationDto(invitation);
  }

  /**
   * Each entry stands alone: one refused address does not cancel the others.
   * Sending the same batch again is safe: addresses already invited are refused.
   */
  async createMany(
    actor: Actor,
    entries: CreateInvitationDto[],
  ): Promise<BulkInvitationsDto> {
    const results: BulkInvitationResultDto[] = [];
    for (const entry of entries) {
      const { email } = entry;
      try {
        const invitation = await this.create(actor, entry);
        results.push({ email, invitation, errorCode: null, message: null });
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        const { code: errorCode, message } = error;
        results.push({ email, invitation: null, errorCode, message });
      }
    }
    const invited = results.filter((result) => result.invitation).length;
    return { invited, refused: results.length - invited, results };
  }

  /**
   * Sends a new link and restarts the validity period. The previous link stops
   * working, and the ADMIN who resends becomes the issuer.
   */
  async resend(actor: Actor, id: string): Promise<InvitationDto> {
    const current = await this.find(id);
    if (!REOPENABLE.includes(current.status)) {
      throw invitationClosed(current.status);
    }
    await this.assertNoAccount(current.email);
    if (current.project) await this.assertProjectOpen(current.project.id);

    const now = new Date();
    const cooldownStart = new Date(
      now.getTime() - RESEND_COOLDOWN_SECONDS * 1000,
    );
    const { token, tokenHash } = createInvitationToken();
    const invitation = await this.inTransaction(async (tx) => {
      // The conditions are part of the update: of two simultaneous requests
      // one wins, and an acceptance or a revocation is never undone.
      const { count } = await tx.userInvitation.updateMany({
        where: {
          id,
          status: { in: REOPENABLE },
          OR: [{ lastSentAt: null }, { lastSentAt: { lte: cooldownStart } }],
        },
        data: {
          status: InvitationStatus.PENDING,
          tokenHash,
          invitedById: actor.userId,
          expiresAt: expiryFrom(now),
          lastSentAt: now,
          sendCount: { increment: 1 },
        },
      });
      const updated = await tx.userInvitation.findUniqueOrThrow({
        where: { id },
        select: INVITATION_VIEW,
      });
      if (count === 0) {
        if (!REOPENABLE.includes(updated.status)) {
          throw invitationClosed(updated.status);
        }
        throw new AppError(
          ErrorCode.INVITATION_RESENT_TOO_SOON,
          `Wait ${RESEND_COOLDOWN_SECONDS} seconds between two e-mails.`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      await this.record(tx, AuditAction.INVITATION_RESENT, updated);
      return updated;
    });
    void this.deliver(invitation, token, actor);
    return toInvitationDto(invitation);
  }

  async revoke(id: string, reason?: string): Promise<InvitationDto> {
    const invitation = await this.inTransaction(async (tx) => {
      const { count } = await tx.userInvitation.updateMany({
        where: { id, deletedAt: null, status: { in: REOPENABLE } },
        data: { status: InvitationStatus.REVOKED, revokedAt: new Date() },
      });
      const updated = await tx.userInvitation.findFirst({
        where: { id, deletedAt: null },
        select: INVITATION_VIEW,
      });
      if (!updated) throw invitationNotFound();
      if (count === 0) throw invitationClosed(updated.status);
      await this.record(tx, AuditAction.INVITATION_REVOKED, updated, {
        reason,
      });
      return updated;
    });
    return toInvitationDto(invitation);
  }

  private async find(id: string): Promise<InvitationRow> {
    const invitation = await this.prisma.db.userInvitation.findUnique({
      where: { id },
      select: INVITATION_VIEW,
    });
    if (!invitation) throw invitationNotFound();
    return invitation;
  }

  private async assertNoAccount(email: string): Promise<void> {
    const user = await this.prisma.unscoped.user.findUnique({
      where: { email },
      select: { deletedAt: true },
    });
    if (user) throw userAlreadyExists(user.deletedAt !== null);
  }

  /** The same rule as adding a member from the project: not to an archived one. */
  private async assertProjectOpen(id: string): Promise<void> {
    const project = await this.prisma.db.project.findUnique({
      where: { id },
      select: { status: true },
    });
    if (!project) throw projectNotFound();
    if (project.status === ProjectStatus.ARCHIVED) throw projectArchived();
  }

  /**
   * Runs after the commit, without delaying the response. Never rejects: a
   * failure is reported to the ADMIN instead.
   */
  private async deliver(
    invitation: InvitationRow,
    token: string,
    actor: Actor,
  ): Promise<void> {
    const {
      id,
      email,
      role,
      project,
      projectRole,
      sendCount,
      createdAt,
      lastSentAt,
      expiresAt,
    } = invitation;
    const isResend = sendCount > 1;
    // After the #: browsers never send that part to a server.
    const acceptUrl = `${this.acceptUrl}#token=${token}`;
    const initials = email
      .split('@')[0]
      .split(/[._+-]+/)
      .filter(Boolean);
    const sent = await this.mail.send({
      kind: 'invitation',
      to: email,
      subject: isResend
        ? 'Your invitation to Vunlera was resent'
        : 'You are invited to Vunlera',
      context: {
        preheader: isResend
          ? 'Your invitation was resent with a new activation link.'
          : 'Accept your invitation to activate your Vunlera account.',
        isResend,
        acceptUrl,
        expiresInHours: INVITATION_TTL_HOURS,
        invitedAtLabel: formatMailDate(lastSentAt ?? createdAt),
        expiresAtLabel: formatMailDate(expiresAt),
        roleLabel: role,
        projectName: project?.name,
        projectRole,
        actorLabel: actor.name,
        recipientInitials: (initials.length >= 2
          ? initials[0][0] + initials[1][0]
          : email.slice(0, 2)
        ).toUpperCase(),
        eventRef: isResend ? 'evt_invite_resent' : 'evt_invite_sent',
      },
      text: [
        'Hello,',
        `${actor.name} invites you to Vunlera as ${role}.`,
        ...(project
          ? [`You will join the project "${project.name}" as ${projectRole}.`]
          : []),
        `Activate your account and choose your password with this link. It works once and expires in ${INVITATION_TTL_HOURS} hours:`,
        acceptUrl,
        'If you did not expect this invitation, ignore this e-mail.',
      ].join('\n\n'),
    });
    if (sent) return;

    try {
      await this.prisma.unscoped.$transaction(async (tx) => {
        // Also lifts the cooldown. Skipped if it was resent in the meantime.
        const { count } = await tx.userInvitation.updateMany({
          where: { id, sendCount },
          data: { lastSentAt: null },
        });
        if (count === 0) return;
        await this.record(
          tx,
          AuditAction.INVITATION_DELIVERY_FAILED,
          invitation,
          {},
          AuditOutcome.FAILURE,
        );
        await this.notifications.create(
          {
            type: NotificationType.INVITATION_DELIVERY_FAILED,
            severity: 'ERROR',
            recipientId: actor.userId,
            title: 'Invitation not sent',
            message: `The invitation e-mail to ${email} could not be sent. Try to resend it.`,
            entityType: 'invitation',
            entityId: id,
          },
          tx,
        );
      });
    } catch (err) {
      this.logger.error(
        { err, eventType: 'invitation.delivery_report_failed', id },
        'Failed delivery could not be recorded',
      );
    }
  }

  private record(
    tx: Prisma.TransactionClient,
    action: AuditAction,
    { id, email, role, project, projectRole }: InvitationRow,
    extra: Record<string, unknown> = {},
    outcome: AuditOutcome = AuditOutcome.SUCCESS,
  ): Promise<void> {
    return this.audit.record(
      {
        action,
        outcome,
        resourceType: 'invitation',
        resourceId: id,
        projectId: project?.id,
        metadata: { email, role, projectRole, ...extra },
      },
      tx,
    );
  }

  private async inTransaction<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.prisma.unscoped.$transaction(work);
    } catch (error) {
      // Index user_invitations_pending_email_key: someone else was faster.
      throw isUniqueViolation(error) ? invitationAlreadyPending() : error;
    }
  }
}
