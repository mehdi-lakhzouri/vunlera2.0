import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../common/http/pagination';
import { USER_REF, UserRef } from '../../../common/http/user-ref';
import { ToBoolean } from '../../../common/http/validators';
import type { Prisma } from '../../../generated/prisma/client';
import { NotificationSeverity } from '../../../generated/prisma/enums';
import { NotificationType } from '../notification-types';

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'true: unread only. false: read only.' })
  @IsOptional()
  @ToBoolean()
  @IsBoolean()
  unread?: boolean;

  @ApiPropertyOptional({ enum: NotificationType, enumName: 'NotificationType' })
  @IsOptional()
  @IsEnum(NotificationType)
  type?: NotificationType;

  @ApiPropertyOptional({
    enum: NotificationSeverity,
    enumName: 'NotificationSeverity',
  })
  @IsOptional()
  @IsEnum(NotificationSeverity)
  severity?: NotificationSeverity;
}

export const NOTIFICATION_VIEW = {
  id: true,
  type: true,
  severity: true,
  title: true,
  message: true,
  entityType: true,
  entityId: true,
  projectId: true,
  readAt: true,
  createdAt: true,
  actor: { select: USER_REF },
} satisfies Prisma.NotificationSelect;

export class NotificationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: NotificationType, enumName: 'NotificationType' })
  type!: string;
  @ApiProperty({ enum: NotificationSeverity, enumName: 'NotificationSeverity' })
  severity!: NotificationSeverity;
  @ApiProperty() title!: string;
  @ApiProperty() message!: string;
  @ApiProperty({
    type: String,
    nullable: true,
    example: 'project',
    description: 'What the notification points at, with entityId.',
  })
  entityType!: string | null;
  @ApiProperty({ type: String, nullable: true }) entityId!: string | null;
  @ApiProperty({ type: String, format: 'uuid', nullable: true })
  projectId!: string | null;
  @ApiProperty({ type: Date, nullable: true, description: 'Null: unread.' })
  readAt!: Date | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty({ type: UserRef, nullable: true, description: 'Who caused it.' })
  actor!: UserRef | null;
}

export class NotificationCountDto {
  @ApiProperty() count!: number;
}
