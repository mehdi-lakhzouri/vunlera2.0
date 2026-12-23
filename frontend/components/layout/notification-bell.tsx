"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Bell } from "lucide-react"

import { SEVERITY_DOT } from "@/components/shared/badges"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { errorMessage } from "@/lib/api/errors"
import type { AppNotification } from "@/lib/api/models"
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotifications,
  useUnreadCount,
} from "@/lib/api/notifications"
import { notificationHref } from "@/lib/navigation"
import { cn, formatRelativeTime } from "@/lib/utils"

export function NotificationBell() {
  const router = useRouter()
  const [open, setOpen] = React.useState(false)
  const { data: unread = 0 } = useUnreadCount()
  const { data, error, isPending } = useNotifications({ limit: 8 }, open)
  const markRead = useMarkNotificationRead()
  const markAll = useMarkAllNotificationsRead()

  function follow(notification: AppNotification) {
    if (!notification.readAt) markRead.mutate(notification.id)
    setOpen(false)
    router.push(notificationHref(notification) ?? "/notifications")
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={
            unread > 0 ? `Notifications, ${unread} unread` : "Notifications"
          }
          className="relative text-muted-foreground"
        >
          <Bell className="size-4" />
          {unread > 0 ? (
            <span
              aria-hidden
              className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(20rem,calc(100vw-2rem))] gap-0 p-0"
      >
        <div className="flex h-11 items-center justify-between border-b px-3">
          <span className="text-sm font-semibold">Notifications</span>
          {unread > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              className="text-xs"
              disabled={markAll.isPending}
              onClick={() => markAll.mutate()}
            >
              Mark all read
            </Button>
          ) : null}
        </div>
        <ScrollArea className="h-80">
          {isPending ? (
            <div className="space-y-3 p-3" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-14 rounded-xl" />
              ))}
            </div>
          ) : error ? (
            <p role="alert" className="p-6 text-center text-sm text-destructive">
              {errorMessage(error)}
            </p>
          ) : data.data.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              You&apos;re all caught up.
            </p>
          ) : (
            data.data.map((notification) => (
              <button
                key={notification.id}
                type="button"
                onClick={() => follow(notification)}
                className={cn(
                  "flex w-full items-start gap-2 border-b px-3 py-2.5 text-left outline-none last:border-0 hover:bg-muted/50 focus-visible:bg-muted",
                  !notification.readAt && "bg-primary/5",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "mt-1 size-2 shrink-0 rounded-full",
                    notification.readAt
                      ? "bg-muted"
                      : SEVERITY_DOT[notification.severity],
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm leading-tight font-medium">
                    {notification.title}
                    {notification.readAt ? null : (
                      <span className="sr-only"> (unread)</span>
                    )}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
                    {notification.message}
                  </span>
                  <span className="mt-1 block text-[11px] text-muted-foreground">
                    {formatRelativeTime(notification.createdAt)}
                  </span>
                </span>
              </button>
            ))
          )}
        </ScrollArea>
        <div className="border-t px-3 py-2">
          <Button variant="ghost" size="sm" className="w-full text-xs" asChild>
            <Link href="/notifications" onClick={() => setOpen(false)}>
              View all notifications
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
