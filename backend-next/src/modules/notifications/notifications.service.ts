import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../../common/errors/app-error';
import { ErrorCode } from '../../common/errors/error-codes';
import { Paginated, toSkipTake } from '../../common/http/pagination';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { Prisma } from '../../generated/prisma/client';
import {
  type ListNotificationsQueryDto,
  NOTIFICATION_VIEW,
  type NotificationDto,
} from './dto/notification.dto';
import type { NotificationType } from './notification-types';

type NotificationWriter = Pick<Prisma.TransactionClient, 'notification'>;

export type NewNotification = Omit<
  Prisma.NotificationCreateManyInput,
  'type'
> & { type: NotificationType };

/**
 * Writes in-app notifications in the transaction of what they announce, and
 * lets their recipient, and nobody else, read them.
 */
@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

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

  async list(
    recipientId: string,
    query: ListNotificationsQueryDto,
  ): Promise<Paginated<NotificationDto>> {
    const where: Prisma.NotificationWhereInput = {
      recipientId,
      type: query.type,
      severity: query.severity,
    };
    if (query.unread !== undefined) {
      where.readAt = query.unread ? null : { not: null };
    }
    const [items, total] = await Promise.all([
      this.prisma.db.notification.findMany({
        where,
        select: NOTIFICATION_VIEW,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...toSkipTake(query),
      }),
      this.prisma.db.notification.count({ where }),
    ]);
    return new Paginated(items, total, query);
  }

  countUnread(recipientId: string): Promise<number> {
    return this.prisma.db.notification.count({
      where: { recipientId, readAt: null },
    });
  }

  /** Marking twice keeps the first date. */
  async markRead(recipientId: string, id: string): Promise<NotificationDto> {
    await this.prisma.db.notification.updateMany({
      where: { id, recipientId, readAt: null },
      data: { readAt: new Date() },
    });
    const notification = await this.prisma.db.notification.findFirst({
      where: { id, recipientId },
      select: NOTIFICATION_VIEW,
    });
    if (!notification) {
      throw new AppError(
        ErrorCode.NOTIFICATION_NOT_FOUND,
        'Notification not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return notification;
  }

  async markAllRead(recipientId: string): Promise<number> {
    const { count } = await this.prisma.db.notification.updateMany({
      where: { recipientId, readAt: null },
      data: { readAt: new Date() },
    });
    return count;
  }
}
