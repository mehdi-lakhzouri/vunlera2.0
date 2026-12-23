"use client"

import Link from "next/link"
import { Bell, Check, CheckCheck, Clock } from "lucide-react"

import { FilterSelect } from "@/components/data-table/filter-select"
import { ListToolbar } from "@/components/data-table/list-toolbar"
import { TablePagination } from "@/components/data-table/table-pagination"
import { useListState } from "@/components/data-table/use-list-state"
import { SeverityIcon } from "@/components/notifications/severity-icon"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { PageHeader } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemFooter,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import type { AppNotification, NotificationSeverity } from "@/lib/api/models"
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadCount,
} from "@/lib/api/notifications"
import { notificationHref } from "@/lib/navigation"
import { cn, formatDateTime, formatRelativeTime } from "@/lib/utils"

const SEVERITIES: NotificationSeverity[] = [
  "INFO",
  "SUCCESS",
  "WARNING",
  "ERROR",
]

type Filters = {
  state: "unread" | "read" | undefined
  severity: NotificationSeverity | undefined
}

export default function NotificationsPage() {
  const list = useListState<Filters>({
    filters: { state: undefined, severity: undefined },
  })
  const { page, limit, state, severity } = list.params
  const { data, error, isPlaceholderData, refetch } = useNotifications({
    page,
    limit,
    severity,
    unread: state && state === "unread",
  })
  const { data: unread = 0 } = useUnreadCount()
  const markAll = useMarkAllNotificationsRead()
  const notifications = data?.data

  return (
    <div className="dashboard-enter mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Notifications"
        description="Project assignments, lifecycle updates, and account activity."
      >
        <Button
          variant="outline"
          size="sm"
          disabled={unread === 0 || markAll.isPending}
          onClick={() => markAll.mutate()}
        >
          <CheckCheck className="size-4" />
          {unread > 0 ? `Mark ${unread} as read` : "All read"}
        </Button>
      </PageHeader>

      <ListToolbar
        list={list}
        filters={
          <>
            <FilterSelect
              label="State"
              all="Read and unread"
              options={["unread", "read"]}
              value={list.filters.state}
              onChange={(value) => list.setFilter("state", value)}
            />
            <FilterSelect
              label="Severity"
              all="Any severity"
              options={SEVERITIES}
              value={list.filters.severity}
              onChange={(value) => list.setFilter("severity", value)}
            />
          </>
        }
      />

      {error && !notifications ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !notifications ? (
        <div className="space-y-3" aria-busy="true">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : notifications.length === 0 ? (
        list.isFiltered ? (
          <NoMatch onClear={list.reset} />
        ) : (
          <EmptyState
            icon={Bell}
            title="You're all caught up"
            description="News about your projects and your account appears here."
          />
        )
      ) : (
        <ItemGroup className={cn("gap-3", isPlaceholderData && "opacity-60")}>
          {notifications.map((notification) => (
            <NotificationItem
              key={notification.id}
              notification={notification}
            />
          ))}
        </ItemGroup>
      )}

      <TablePagination list={list} total={data?.meta.pagination?.total ?? 0} />
    </div>
  )
}

function NotificationItem({ notification }: { notification: AppNotification }) {
  const { id, title, message, severity, actor, entityType, readAt, createdAt } =
    notification
  const markRead = useMarkNotificationRead()
  const href = notificationHref(notification)
  const read = () => {
    if (!readAt) markRead.mutate(id)
  }

  return (
    <Item
      role="listitem"
      variant="outline"
      className={cn("items-start", !readAt && "border-primary/30 bg-primary/5")}
    >
      <SeverityIcon severity={severity} />
      <ItemContent className="min-w-0">
        <ItemTitle>
          {title}
          {readAt ? null : <Badge>New</Badge>}
        </ItemTitle>
        <ItemDescription className="line-clamp-none">{message}</ItemDescription>
      </ItemContent>
      {readAt ? null : (
        <ItemActions>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Mark “${title}” as read`}
            disabled={markRead.isPending}
            onClick={read}
          >
            <Check className="size-4" />
            <span className="max-sm:hidden">Mark read</span>
          </Button>
        </ItemActions>
      )}
      <ItemFooter className="justify-start gap-4 pl-13 text-xs text-muted-foreground">
        <time
          dateTime={createdAt}
          title={formatDateTime(createdAt)}
          className="flex items-center gap-1"
        >
          <Clock className="size-3.5" /> {formatRelativeTime(createdAt)}
        </time>
        {actor ? <span>{actor.name}</span> : null}
        {href ? (
          <Link
            href={href}
            onClick={read}
            className="text-foreground underline underline-offset-4"
          >
            Open the {entityType === "target" ? "target" : "project"}
          </Link>
        ) : null}
      </ItemFooter>
    </Item>
  )
}
