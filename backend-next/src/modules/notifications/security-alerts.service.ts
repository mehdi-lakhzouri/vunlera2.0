import { Injectable, Logger } from '@nestjs/common';
import { getRequestContext } from '../../common/context/request-context';
import { AppConfig } from '../../config/app-config';
import {
  LOCKOUT_SECONDS,
  MAX_FAILED_LOGINS,
} from '../../core/auth/auth.constants';
import { describeDevice, formatMailDate } from '../../core/mail/mail-templates';
import { MailService } from '../../core/mail/mail.service';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  type GlobalRole,
  NotificationSeverity,
  type Prisma,
} from '../../generated/prisma/client';
import { NotificationType } from './notification-types';
import { NotificationsService } from './notifications.service';

export interface SecurityAlert {
  type: NotificationType;
  severity: NotificationSeverity;
  title: string;
  message: string;
  /** Decided by an ADMIN, whose address and device are not disclosed. */
  byAdmin?: boolean;
}

const { INFO, WARNING } = NotificationSeverity;

/** What the owner of an account must learn about it, wherever they are. */
export const securityAlerts = {
  passwordChanged: {
    type: NotificationType.PASSWORD_CHANGED,
    severity: WARNING,
    title: 'Your password was changed',
    message: 'It was changed from an open session. The others have ended.',
  },
  passwordReset: {
    type: NotificationType.PASSWORD_CHANGED,
    severity: WARNING,
    title: 'Your password was changed',
    message: 'It was changed with a reset link. Every session has ended.',
  },
  emailChanged: {
    type: NotificationType.EMAIL_CHANGED,
    severity: WARNING,
    title: 'Your e-mail address was changed',
    message: 'The account now uses another address. Every session has ended.',
  },
  mfaEnabled: {
    type: NotificationType.MFA_ENABLED,
    severity: INFO,
    title: 'Authenticator app added',
    message: 'Sign-ins now ask for a code of your authenticator app.',
  },
  mfaDisabled: {
    type: NotificationType.MFA_DISABLED,
    severity: WARNING,
    title: 'Authenticator app removed',
    message: 'Sign-ins no longer ask for a code of your authenticator app.',
  },
  mfaReset: {
    type: NotificationType.MFA_RESET,
    severity: WARNING,
    title: 'Your second factors were reset',
    message:
      'An administrator removed your authenticator app and passkeys. Every session has ended.',
    byAdmin: true,
  },
  backupCodesRegenerated: {
    type: NotificationType.MFA_BACKUP_CODES_REGENERATED,
    severity: WARNING,
    title: 'New recovery codes',
    message: 'Recovery codes were generated. The previous ones are void.',
  },
  passkeyAdded: {
    type: NotificationType.PASSKEY_ADDED,
    severity: WARNING,
    title: 'Passkey added',
    message: 'A new passkey can sign in to your account.',
  },
  passkeyRemoved: {
    type: NotificationType.PASSKEY_REMOVED,
    severity: WARNING,
    title: 'Passkey removed',
    message: 'One of your passkeys can no longer sign in to your account.',
  },
  accountLocked: {
    type: NotificationType.ACCOUNT_LOCKED,
    severity: WARNING,
    title: 'Your account was temporarily locked',
    message: `Sign-ins are refused for ${LOCKOUT_SECONDS / 60} minutes after ${MAX_FAILED_LOGINS} failed attempts.`,
  },
  accountSuspended: {
    type: NotificationType.ACCOUNT_SUSPENDED,
    severity: WARNING,
    title: 'Your account was suspended',
    message:
      'An administrator suspended your account. Every session has ended.',
    byAdmin: true,
  },
  accountReactivated: {
    type: NotificationType.ACCOUNT_REACTIVATED,
    severity: INFO,
    title: 'Account active again',
    message: 'Your account is no longer suspended.',
    byAdmin: true,
  },
  roleChanged: (role: GlobalRole) => ({
    type: NotificationType.ROLE_CHANGED,
    severity: INFO,
    title: 'Your role changed',
    message: `You are now ${role}. Sign in again to continue.`,
    byAdmin: true,
  }),
} satisfies Record<
  string,
  SecurityAlert | ((role: GlobalRole) => SecurityAlert)
>;

const mailKind = (type: NotificationType) => {
  switch (type) {
    case NotificationType.PASSWORD_CHANGED:
      return 'password-changed';
    case NotificationType.ACCOUNT_LOCKED:
      return 'account-locked';
    case NotificationType.ACCOUNT_SUSPENDED:
      return 'account-suspended';
    default:
      return 'security-alert';
  }
};

/**
 * Tells the owner of an account what happened to it, in the application and by
 * e-mail: whoever took over the session could hide the former.
 */
@Injectable()
export class SecurityAlertsService {
  private readonly logger = new Logger(SecurityAlertsService.name);
  private readonly frontendUrl: string;

  constructor(
    config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly mailer: MailService,
  ) {
    this.frontendUrl = config.get('FRONTEND_URL', { infer: true });
  }

  /**
   * For what the owner did, once it has happened. Never rejects. An address
   * without an account is ignored; `sendTo` replaces the current address.
   */
  async raise(
    account: { id: string } | { email: string },
    alert: SecurityAlert,
    { sendTo }: { sendTo?: string } = {},
  ): Promise<void> {
    try {
      const user = await this.prisma.db.user.findUnique({
        where:
          'id' in account
            ? account
            : { email: account.email.trim().toLowerCase() },
        select: { id: true, name: true, email: true },
      });
      if (!user) return;
      this.mail({ name: user.name, email: sendTo ?? user.email }, alert);
      await this.record(this.prisma.unscoped, user.id, alert);
    } catch (err) {
      this.logger.error(
        { err, eventType: 'security_alert.failed', type: alert.type },
        'Security alert could not be raised',
      );
    }
  }

  /** The in-app half, in the transaction of a change. Then call `mail`. */
  record(
    tx: Pick<Prisma.TransactionClient, 'notification'>,
    userId: string,
    { type, severity, title, message }: SecurityAlert,
    actorId?: string,
  ): Promise<void> {
    return this.notifications.create(
      {
        type,
        severity,
        title,
        message,
        recipientId: userId,
        actorId,
        entityType: 'user',
        entityId: userId,
      },
      tx,
    );
  }

  /** The e-mail half, once the change is committed. Does not wait. */
  mail(to: { name: string; email: string }, alert: SecurityAlert): void {
    const { type, title, message, byAdmin } = alert;
    const request = byAdmin ? undefined : getRequestContext();
    const when = formatMailDate(new Date());
    const ipAddress = request?.ipAddress ?? 'Unknown';
    const device = describeDevice(request?.userAgent);
    const resetUrl = `${this.frontendUrl}/forgot-password`;
    this.mailer.sendInBackground({
      kind: mailKind(type),
      to: to.email,
      subject: `Vunlera: ${title.charAt(0).toLowerCase()}${title.slice(1)}`,
      context: {
        preheader: message,
        title,
        message,
        byAdmin: !!byAdmin,
        whenLabel: when,
        lockedUntilLabel: formatMailDate(
          new Date(Date.now() + LOCKOUT_SECONDS * 1_000),
        ),
        attemptCount: MAX_FAILED_LOGINS,
        ipAddressLabel: ipAddress,
        deviceLabel: device,
        accountUrl: this.frontendUrl,
        forgotPasswordUrl: resetUrl,
        eventRef: `evt_${type.toLowerCase()}`,
      },
      text: [
        `Hello ${to.name},`,
        `${title}. ${message}`,
        ...(byAdmin
          ? [`Date: ${when}`, 'Questions? Contact your administrator.']
          : [
              `Date: ${when}\nIP address: ${ipAddress}\nDevice: ${device}`,
              `If this was not you, reset your password now and tell your administrator:\n${resetUrl}`,
            ]),
      ].join('\n\n'),
    });
  }
}
