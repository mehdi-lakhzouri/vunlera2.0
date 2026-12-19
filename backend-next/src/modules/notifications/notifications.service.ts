import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';

export const NotificationType = {
  ROLE_CHANGED: 'ROLE_CHANGED',
  ACCOUNT_REACTIVATED: 'ACCOUNT_REACTIVATED',
  SECURITY_POLICY_UPDATED: 'SECURITY_POLICY_UPDATED',
  INVITATION_ACCEPTED: 'INVITATION_ACCEPTED',
  INVITATION_DELIVERY_FAILED: 'INVITATION_DELIVERY_FAILED',
  PROJECT_MEMBER_ADDED: 'PROJECT_MEMBER_ADDED',
  PROJECT_MEMBER_ROLE_CHANGED: 'PROJECT_MEMBER_ROLE_CHANGED',
  PROJECT_MEMBER_REMOVED: 'PROJECT_MEMBER_REMOVED',
  PROJECT_OWNERSHIP_RECEIVED: 'PROJECT_OWNERSHIP_RECEIVED',
  PROJECT_ARCHIVED: 'PROJECT_ARCHIVED',
  PROJECT_UNARCHIVED: 'PROJECT_UNARCHIVED',
} as const;

export type NotificationType =
  (typeof NotificationType)[keyof typeof NotificationType];

type NotificationWriter = Pick<Prisma.TransactionClient, 'notification'>;

export type NewNotification = Omit<
  Prisma.NotificationCreateManyInput,
  'type'
> & { type: NotificationType };

/** Writes in-app notifications in the transaction of what they announce. */
@Injectable()
export class NotificationsService {
  create(notification: NewNotification, tx: NotificationWriter): Promise<void> {
    return this.createMany([notification], tx);
  }

  async createMany(
    notifications: NewNotification[],
    tx: NotificationWriter,
  ): Promise<void> {
    if (notifications.length === 0) return;
    await tx.notification.createMany({ data: notifications });
  }
}
