import { Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { AuthService } from '../../core/auth/auth.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  AuditOutcome,
  GlobalRole,
  InvitationStatus,
  type Prisma,
} from '../../generated/prisma/client';
import { AuditAction } from '../audit/audit.constants';
import { type AuditEvent, AuditService } from '../audit/audit.service';
import {
  NotificationsService,
  NotificationType,
} from '../notifications/notifications.service';
import { SessionPolicyService } from '../security-policies/session-policy.service';
import type { AcceptInvitationDto } from './dto/invitation.requests';
import type {
  AcceptedInvitationDto,
  InvitationPreviewDto,
} from './dto/invitation.responses';
import { effectiveStatus } from './invitation-status';
import { hashInvitationToken } from './invitation-token';
import {
  invitationClosed,
  invitationNotFound,
  invitationNotHonoured,
  isUniqueViolation,
  userAlreadyExists,
} from './invitations.errors';

const WITH_ISSUER_AND_PROJECT = {
  project: { select: { id: true, name: true, deletedAt: true } },
  invitedBy: {
    select: { id: true, name: true, role: true, banned: true, deletedAt: true },
  },
} satisfies Prisma.UserInvitationInclude;

type Invitation = Prisma.UserInvitationGetPayload<{
  include: typeof WITH_ISSUER_AND_PROJECT;
}>;

function assertPending(invitation: Invitation): void {
  const status = effectiveStatus(invitation);
  if (status !== InvitationStatus.PENDING) throw invitationClosed(status);
}

/**
 * An invitation carries the authority of its issuer. If that ADMIN has since
 * been suspended, demoted or deleted, another ADMIN has to resend it.
 */
function issuerOf({
  invitedBy: issuer,
  project,
}: Invitation): NonNullable<Invitation['invitedBy']> {
  const active =
    issuer?.role === GlobalRole.ADMIN && !issuer.banned && !issuer.deletedAt;
  if (!active || project?.deletedAt) throw invitationNotHonoured();
  return issuer;
}

/** The invitee side: no session yet, the token is the only credential. */
@Injectable()
export class InvitationAcceptanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly policies: SessionPolicyService,
  ) {}

  async preview(token: string): Promise<InvitationPreviewDto> {
    const invitation = await this.findByToken(token);
    return this.auditingRefusal(invitation, async () => {
      assertPending(invitation);
      const issuer = issuerOf(invitation);
      const { mfaRequired } = await this.policies.forRole(invitation.role);
      return {
        email: invitation.email,
        role: invitation.role,
        projectName: invitation.project?.name ?? null,
        projectRole: invitation.projectRole,
        invitedByName: issuer.name,
        expiresAt: invitation.expiresAt,
        mfaRequired,
      };
    });
  }

  async accept({
    token,
    password,
    ...name
  }: AcceptInvitationDto): Promise<AcceptedInvitationDto> {
    const invitation = await this.findByToken(token);
    return this.auditingRefusal(invitation, async () => {
      // Checked before hashing: a dead link must not cost an Argon2 hash.
      assertPending(invitation);
      issuerOf(invitation);
      const { mfaRequired } = await this.policies.forRole(invitation.role);
      const passwordHash = await this.auth.hashPassword(password);
      const userId = await this.activate(invitation, { ...name, passwordHash });
      const { email, role, projectId } = invitation;
      return { userId, email, role, projectId, mfaRequired };
    });
  }

  /**
   * Uses up the token, creates the account with its password and joins the
   * project: all in one transaction.
   */
  private async activate(
    { id, tokenHash }: Invitation,
    person: { firstName: string; lastName: string; passwordHash: string },
  ): Promise<string> {
    try {
      return await this.prisma.unscoped.$transaction(async (tx) => {
        const invitation = await this.claim(tx, id, tokenHash);
        const { email, role, projectId, project, projectRole } = invitation;
        const issuer = issuerOf(invitation);

        const user = await this.auth.createVerifiedUser(tx, {
          ...person,
          email,
          role,
        });
        await tx.userInvitation.update({
          where: { id },
          data: { acceptedById: user.id },
          select: { id: true },
        });

        const record = (event: Omit<AuditEvent, 'actor' | 'targetUserId'>) =>
          this.audit.record(
            {
              ...event,
              actor: { userId: user.id, email, role },
              targetUserId: user.id,
            },
            tx,
          );
        await record({
          action: AuditAction.INVITATION_ACCEPTED,
          resourceType: 'invitation',
          resourceId: id,
          projectId,
          metadata: { invitedBy: issuer.id },
        });
        await record({
          action: AuditAction.ACCOUNT_CREATED,
          resourceType: 'user',
          resourceId: user.id,
          metadata: { source: 'invitation', role },
        });
        // The token was only ever sent to this address.
        await record({
          action: AuditAction.EMAIL_VERIFIED,
          resourceType: 'user',
          resourceId: user.id,
          metadata: { source: 'invitation' },
        });
        await this.notifications.create(
          {
            type: NotificationType.INVITATION_ACCEPTED,
            severity: 'SUCCESS',
            recipientId: issuer.id,
            actorId: user.id,
            projectId,
            title: 'Invitation accepted',
            message: `${person.firstName} ${person.lastName} (${email}) activated their account.`,
            entityType: 'user',
            entityId: user.id,
          },
          tx,
        );

        if (project && projectRole) {
          await tx.projectMember.create({
            data: {
              projectId: project.id,
              userId: user.id,
              role: projectRole,
              addedById: issuer.id,
            },
            select: { id: true },
          });
          await record({
            action: AuditAction.PROJECT_MEMBER_ADDED,
            resourceType: 'project',
            resourceId: project.id,
            projectId: project.id,
            metadata: { projectRole, invitedBy: issuer.id },
          });
          await this.notifications.create(
            {
              type: NotificationType.PROJECT_MEMBER_ADDED,
              recipientId: user.id,
              actorId: issuer.id,
              projectId: project.id,
              title: 'Added to a project',
              message: `You joined "${project.name}" as ${projectRole}.`,
              entityType: 'project',
              entityId: project.id,
            },
            tx,
          );
        }
        return user.id;
      });
    } catch (error) {
      // users.email: the account was created some other way in the meantime.
      throw isUniqueViolation(error) ? userAlreadyExists() : error;
    }
  }

  /**
   * Uses up the token. PostgreSQL locks the row, so of several simultaneous
   * requests one finds it PENDING and the others find it ACCEPTED.
   */
  private async claim(
    tx: Prisma.TransactionClient,
    id: string,
    tokenHash: string,
  ): Promise<Invitation> {
    const now = new Date();
    const { count } = await tx.userInvitation.updateMany({
      where: {
        id,
        tokenHash,
        status: InvitationStatus.PENDING,
        expiresAt: { gt: now },
        deletedAt: null,
      },
      data: { status: InvitationStatus.ACCEPTED, acceptedAt: now },
    });
    const invitation = await tx.userInvitation.findUnique({
      where: { id },
      include: WITH_ISSUER_AND_PROJECT,
    });
    if (invitation && count === 1) return invitation;
    // Used, revoked or expired in between; otherwise resent with a new token.
    if (invitation) assertPending(invitation);
    throw invitationNotFound();
  }

  private async findByToken(token: string): Promise<Invitation> {
    const invitation = await this.prisma.db.userInvitation.findUnique({
      where: { tokenHash: hashInvitationToken(token) },
      include: WITH_ISSUER_AND_PROJECT,
    });
    if (!invitation) throw invitationNotFound();
    return invitation;
  }

  /**
   * Leaves a trace when a real link is refused, for example when it is replayed.
   * Runs outside the transaction, which has been rolled back by then.
   */
  private async auditingRefusal<T>(
    { id, email, projectId }: Invitation,
    work: () => Promise<T>,
  ): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof AppError) {
        await this.audit.observe({
          action: AuditAction.INVITATION_REFUSED,
          outcome: AuditOutcome.DENIED,
          resourceType: 'invitation',
          resourceId: id,
          projectId,
          metadata: { email, reason: error.code },
        });
      }
      throw error;
    }
  }
}
