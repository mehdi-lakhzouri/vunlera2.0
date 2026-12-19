import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Principal } from '../../common/context/request-context';
import { ApiEnvelope, ApiErrors } from '../../common/http/api-docs';
import type { Paginated } from '../../common/http/pagination';
import { AnyRole, CurrentUser } from '../../core/auth/decorators';
import {
  ListNotificationsQueryDto,
  NotificationCountDto,
  NotificationDto,
} from './dto/notification.dto';
import { NotificationsService } from './notifications.service';

/** Always the caller's own notifications, ADMIN included. */
@ApiTags('Notifications')
@ApiCookieAuth()
@Controller({ path: 'notifications', version: '1' })
@AnyRole()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'Own notifications, newest first.' })
  @ApiEnvelope(NotificationDto, { list: true })
  list(
    @CurrentUser() user: Principal,
    @Query() query: ListNotificationsQueryDto,
  ): Promise<Paginated<NotificationDto>> {
    return this.notifications.list(user.userId, query);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'How many are unread.' })
  @ApiEnvelope(NotificationCountDto)
  async unreadCount(
    @CurrentUser() user: Principal,
  ): Promise<NotificationCountDto> {
    return { count: await this.notifications.countUnread(user.userId) };
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all as read. Returns how many were unread.' })
  @ApiEnvelope(NotificationCountDto)
  async readAll(@CurrentUser() user: Principal): Promise<NotificationCountDto> {
    return { count: await this.notifications.markAllRead(user.userId) };
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark one as read. Can be repeated.' })
  @ApiEnvelope(NotificationDto)
  @ApiErrors({ 404: 'NOTIFICATION_NOT_FOUND' })
  read(
    @CurrentUser() user: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<NotificationDto> {
    return this.notifications.markRead(user.userId, id);
  }
}
