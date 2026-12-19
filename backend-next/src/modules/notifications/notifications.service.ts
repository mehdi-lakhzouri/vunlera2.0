import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client';

export const NotificationType = {
  INVITATION_ACCEPTED: 'INVITATION_ACCEPTED',
  INVITATION_DELIVERY_FAILED: 'INVITATION_DELIVERY_FAILED',
  PROJECT_MEMBER_ADDED: 'PROJECT_MEMBER_ADDED',
} as const;

export type NotificationType =
  (typeof NotificationType)[keyof typeof NotificationType];

export type NewNotification = Omit<
  Prisma.NotificationUncheckedCreateInput,
  'type'
> & { type: NotificationType };

/** Writes in-app notifications in the transaction of what they announce. */
@Injectable()
export class NotificationsService {
  async create(
    notification: NewNotification,
    tx: Pick<Prisma.TransactionClient, 'notification'>,
  ): Promise<void> {
    await tx.notification.create({ data: notification, select: { id: true } });
  }
}
