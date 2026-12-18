"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  CircleCheck,
  Clock,
  ExternalLink,
  Inbox,
  Info,
  Loader2,
  MoreHorizontal,
  Search,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { notificationsApi } from "@/lib/api/endpoints";
import type { AppNotification, NotificationSeverity } from "@/lib/api/types";
import { useNotifications } from "@/lib/notifications/notifications-context";
import {
  humanizeActionCode,
  NOTIFICATION_SEVERITY_DOT,
} from "@/lib/projects/ui";
import { cn, formatRelativeTime } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type ReadFilter = "all" | "unread" | "read";
type SeverityFilter = "all" | NotificationSeverity;

const SEVERITY_META: Record<
  NotificationSeverity,
  {
    label: string;
    badge: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  INFO: {
    label: "Info",
    badge: "border-sky-500/30 bg-sky-500/10 text-sky-600",
    icon: Info,
  },
  SUCCESS: {
    label: "Success",
    badge: "border-green-500/30 bg-green-500/10 text-green-600",
    icon: CircleCheck,
  },
  WARNING: {
    label: "Warning",
    badge: "border-orange-500/30 bg-orange-500/10 text-orange-600",
    icon: TriangleAlert,
  },
  ERROR: {
    label: "Error",
    badge: "border-red-500/30 bg-red-500/10 text-red-600",
    icon: AlertCircle,
  },
};

export default function NotificationsPage() {
  const { refresh } = useNotifications();
  const [items, setItems] = React.useState<AppNotification[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState(false);
  const [readFilter, setReadFilter] = React.useState<ReadFilter>("all");
  const [severityFilter, setSeverityFilter] =
    React.useState<SeverityFilter>("all");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [query, setQuery] = React.useState("");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [busyAll, setBusyAll] = React.useState(false);
  const [selected, setSelected] = React.useState<AppNotification | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const { data } = await notificationsApi.list({
        isRead: readFilter === "all" ? undefined : readFilter === "read",
        limit: 100,
      });
      setItems(data);
    } catch (e) {
      setError(true);
      toast.error(
        e instanceof ApiError ? e.message : "Failed to load notifications.",
      );
    } finally {
      setLoading(false);
    }
  }, [readFilter]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const notificationTypes = React.useMemo(
    () => Array.from(new Set(items.map((item) => item.type))).sort(),
    [items],
  );

  const filteredItems = React.useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return items.filter((item) => {
      const matchesSeverity =
        severityFilter === "all" || item.severity === severityFilter;
      const matchesType = typeFilter === "all" || item.type === typeFilter;
      const matchesQuery =
        !normalized ||
        [item.title, item.message, item.type, item.actor?.displayName ?? ""]
          .join(" ")
          .toLowerCase()
          .includes(normalized);
      return matchesSeverity && matchesType && matchesQuery;
    });
  }, [items, query, severityFilter, typeFilter]);

  const unreadCount = items.filter((item) => !item.isRead).length;
  const linkedProjects = new Set(
    items.map((item) => item.projectId).filter(Boolean),
  ).size;
  const actionRequired = items.filter(
    (item) => item.severity === "WARNING" || item.severity === "ERROR",
  ).length;

  async function markRead(notification: AppNotification) {
    setBusyId(notification.id);
    try {
      await notificationsApi.markRead(notification.id);
      setItems((prev) =>
        prev.map((item) =>
          item.id === notification.id
            ? { ...item, isRead: true, readAt: new Date().toISOString() }
            : item,
        ),
      );
      setSelected((current) =>
        current?.id === notification.id
          ? { ...current, isRead: true, readAt: new Date().toISOString() }
          : current,
      );
      void refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function openNotification(notification: AppNotification) {
    setSelected(notification);
    if (!notification.isRead) await markRead(notification);
  }

  async function remove(notification: AppNotification) {
    setBusyId(notification.id);
    try {
      await notificationsApi.remove(notification.id);
      setItems((prev) => prev.filter((item) => item.id !== notification.id));
      setSelected((current) =>
        current?.id === notification.id ? null : current,
      );
      void refresh();
      toast.success("Notification deleted.");
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function markAllRead() {
    setBusyAll(true);
    try {
      const { data } = await notificationsApi.markAllRead();
      const readAt = new Date().toISOString();
      setItems((prev) =>
        prev.map((item) => ({ ...item, isRead: true, readAt })),
      );
      setSelected((current) =>
        current ? { ...current, isRead: true, readAt } : current,
      );
      void refresh();
      toast.success(`Marked ${data.updatedCount} as read.`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action failed.");
    } finally {
      setBusyAll(false);
    }
  }

  return (
    <TooltipProvider>
      <div className="mx-auto max-w-6xl space-y-6 dashboard-enter">
        <div className="enter-up flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">
              Notifications
            </h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Project assignments, lifecycle updates, and account activity.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={unreadCount === 0 || busyAll}
            onClick={markAllRead}
          >
            {busyAll ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <CheckCheck className="size-4" />
            )}
            Mark all read
          </Button>
        </div>

        <div className="enter-up grid gap-4 md:grid-cols-4">
          <MetricCard
            title="Total"
            value={items.length}
            description="Loaded notifications"
            icon={<Bell className="size-4" />}
          />
          <MetricCard
            title="Unread"
            value={unreadCount}
            description="Need review"
            icon={<BellRing className="size-4" />}
          />
          <MetricCard
            title="Action"
            value={actionRequired}
            description="Warnings and errors"
            icon={<TriangleAlert className="size-4" />}
          />
          <MetricCard
            title="Projects"
            value={linkedProjects}
            description="Linked updates"
            icon={<ExternalLink className="size-4" />}
          />
        </div>

        <Card className="enter-up bg-card/80 shadow-sm">
          <CardContent className="p-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
              <Tabs
                value={readFilter}
                onValueChange={(value) => setReadFilter(value as ReadFilter)}
              >
                <TabsList className="grid h-10 w-full grid-cols-3 lg:w-[320px]">
                  <TabsTrigger value="all">All</TabsTrigger>
                  <TabsTrigger value="unread">Unread</TabsTrigger>
                  <TabsTrigger value="read">Read</TabsTrigger>
                </TabsList>
              </Tabs>
              <div className="relative min-w-0 flex-1">
                <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search title, message, actor, or type..."
                  className="h-10 pl-9"
                />
              </div>
              <Select
                value={severityFilter}
                onValueChange={(value) =>
                  setSeverityFilter(value as SeverityFilter)
                }
              >
                <SelectTrigger className="h-10 w-full lg:w-[150px]">
                  <SelectValue placeholder="Severity" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All severity</SelectItem>
                  <SelectItem value="INFO">Info</SelectItem>
                  <SelectItem value="SUCCESS">Success</SelectItem>
                  <SelectItem value="WARNING">Warning</SelectItem>
                  <SelectItem value="ERROR">Error</SelectItem>
                </SelectContent>
              </Select>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="h-10 w-full lg:w-[180px]">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All types</SelectItem>
                  {notificationTypes.map((type) => (
                    <SelectItem key={type} value={type}>
                      {humanizeActionCode(type)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card>

        {error ? (
          <Alert variant="destructive" className="enter-up">
            <AlertCircle className="size-4" />
            <AlertTitle>Could not load notifications</AlertTitle>
            <AlertDescription className="flex items-center justify-between gap-3">
              <span>Refresh the feed and try again.</span>
              <Button variant="outline" size="sm" onClick={() => void load()}>
                Retry
              </Button>
            </AlertDescription>
          </Alert>
        ) : loading ? (
          <div className="enter-up space-y-3">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-24 w-full rounded-3xl" />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <Card className="enter-up border-dashed">
            <CardContent className="flex flex-col items-center justify-center gap-3 py-16 text-center">
              <span className="flex size-12 items-center justify-center rounded-full bg-muted">
                <Inbox className="size-6 text-muted-foreground" />
              </span>
              <div>
                <h3 className="text-sm font-semibold">No notifications found</h3>
                <p className="text-sm text-muted-foreground">
                  Adjust filters or wait for new project activity.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="enter-up space-y-3">
            {filteredItems.map((notification) => (
              <NotificationCard
                key={notification.id}
                notification={notification}
                busy={busyId === notification.id}
                onOpen={() => void openNotification(notification)}
                onMarkRead={() => void markRead(notification)}
                onRemove={() => void remove(notification)}
              />
            ))}
          </div>
        )}

        <NotificationSheet
          notification={selected}
          onOpenChange={(open) => {
            if (!open) setSelected(null);
          }}
          onMarkRead={(notification) => void markRead(notification)}
          onRemove={(notification) => void remove(notification)}
          busyId={busyId}
        />
      </div>
    </TooltipProvider>
  );
}

function MetricCard({
  title,
  value,
  description,
  icon,
}: {
  title: string;
  value: number;
  description: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-4 p-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight">{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {icon}
        </span>
      </CardContent>
    </Card>
  );
}

function NotificationCard({
  notification,
  busy,
  onOpen,
  onMarkRead,
  onRemove,
}: {
  notification: AppNotification;
  busy: boolean;
  onOpen: () => void;
  onMarkRead: () => void;
  onRemove: () => void;
}) {
  const meta = SEVERITY_META[notification.severity];
  const Icon = meta.icon;

  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("[data-no-row-click]")) return;
        onOpen();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none",
        !notification.isRead && "border-primary/30 bg-primary/5",
      )}
    >
      <CardContent className="p-4">
        <div className="flex items-start gap-4">
          <span className="relative mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-2xl border bg-background">
            <Icon className="size-4" />
            <span
              className={cn(
                "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-background",
                NOTIFICATION_SEVERITY_DOT[notification.severity],
              )}
            />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-semibold">
                {notification.title}
              </p>
              {!notification.isRead ? (
                <Badge variant="secondary" className="h-5 rounded-full text-[10px]">
                  new
                </Badge>
              ) : null}
              <Badge variant="outline" className={cn("h-5 text-[10px]", meta.badge)}>
                {meta.label}
              </Badge>
            </div>
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
              {notification.message}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <Clock className="size-3.5" />
                {formatRelativeTime(notification.createdAt)}
              </span>
              <Badge variant="outline" className="h-5 rounded-xl text-[10px]">
                {humanizeActionCode(notification.type)}
              </Badge>
              {notification.actor ? (
                <span>{notification.actor.displayName}</span>
              ) : null}
              {notification.projectId ? (
                <Link
                  href={`/projects/${notification.projectId}`}
                  data-no-row-click
                  className="text-primary hover:underline"
                >
                  View project
                </Link>
              ) : null}
            </div>
          </div>
          <div
            data-no-row-click
            className="shrink-0"
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" disabled={busy}>
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MoreHorizontal className="size-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={onOpen}>
                  <Info className="size-4" />
                  View details
                </DropdownMenuItem>
                {!notification.isRead ? (
                  <DropdownMenuItem onSelect={onMarkRead}>
                    <Check className="size-4" />
                    Mark read
                  </DropdownMenuItem>
                ) : null}
                {notification.projectId ? (
                  <DropdownMenuItem asChild>
                    <Link href={`/projects/${notification.projectId}`}>
                      <ExternalLink className="size-4" />
                      Open project
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={onRemove}
                >
                  <Trash2 className="size-4" />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function NotificationSheet({
  notification,
  onOpenChange,
  onMarkRead,
  onRemove,
  busyId,
}: {
  notification: AppNotification | null;
  onOpenChange: (open: boolean) => void;
  onMarkRead: (notification: AppNotification) => void;
  onRemove: (notification: AppNotification) => void;
  busyId: string | null;
}) {
  const meta = notification ? SEVERITY_META[notification.severity] : null;
  const Icon = meta?.icon ?? Bell;

  return (
    <Sheet open={!!notification} onOpenChange={onOpenChange}>
      <SheetContent className="h-dvh w-full overflow-hidden p-0 sm:max-w-xl">
        {notification && meta ? (
          <>
            <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
              <div className="flex items-start gap-4">
                <span className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl border bg-background">
                  <Icon className="size-5" />
                  <span
                    className={cn(
                      "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-background",
                      NOTIFICATION_SEVERITY_DOT[notification.severity],
                    )}
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <SheetTitle className="text-xl">
                    {notification.title}
                  </SheetTitle>
                  <SheetDescription className="mt-1">
                    {formatRelativeTime(notification.createdAt)}
                  </SheetDescription>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge variant="outline" className={meta.badge}>
                      {meta.label}
                    </Badge>
                    <Badge variant="outline">
                      {humanizeActionCode(notification.type)}
                    </Badge>
                    <Badge variant={notification.isRead ? "secondary" : "default"}>
                      {notification.isRead ? "Read" : "Unread"}
                    </Badge>
                  </div>
                </div>
              </div>
            </SheetHeader>

            <ScrollArea className="min-h-0 flex-1">
              <div className="space-y-5 p-6">
                <Card>
                  <CardHeader>
                    <CardTitle>Message</CardTitle>
                    <CardDescription>
                      Full notification text and routing context.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <p className="text-sm leading-6">{notification.message}</p>
                    <Separator />
                    <div className="grid gap-3 sm:grid-cols-2">
                      <SheetField
                        label="Created"
                        value={new Date(notification.createdAt).toLocaleString()}
                      />
                      <SheetField
                        label="Read at"
                        value={
                          notification.readAt
                            ? new Date(notification.readAt).toLocaleString()
                            : "Unread"
                        }
                      />
                      <SheetField
                        label="Actor"
                        value={notification.actor?.displayName ?? "System"}
                      />
                      <SheetField
                        label="Project"
                        value={
                          notification.projectId ? (
                            <Link
                              href={`/projects/${notification.projectId}`}
                              className="text-primary hover:underline"
                            >
                              Open linked project
                            </Link>
                          ) : (
                            "No linked project"
                          )
                        }
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Payload</CardTitle>
                    <CardDescription>
                      Structured event data attached by the backend.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <pre className="max-h-64 overflow-auto rounded-2xl border bg-muted/40 p-3 text-xs">
                      {formatPayload(notification.payload)}
                    </pre>
                  </CardContent>
                </Card>
              </div>
            </ScrollArea>

            <SheetFooter className="border-t bg-background p-4">
              <div className="flex w-full flex-col gap-2 sm:flex-row">
                {notification.projectId ? (
                  <Button asChild className="flex-1">
                    <Link href={`/projects/${notification.projectId}`}>
                      <ExternalLink className="size-4" />
                      Open project
                    </Link>
                  </Button>
                ) : null}
                {!notification.isRead ? (
                  <Button
                    variant="outline"
                    className="flex-1"
                    disabled={busyId === notification.id}
                    onClick={() => onMarkRead(notification)}
                  >
                    <Check className="size-4" />
                    Mark read
                  </Button>
                ) : null}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      className="flex-1 text-destructive"
                      disabled={busyId === notification.id}
                      onClick={() => onRemove(notification)}
                    >
                      <Trash2 className="size-4" />
                      Delete
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Remove this notification</TooltipContent>
                </Tooltip>
              </div>
            </SheetFooter>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function SheetField({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border bg-muted/25 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 truncate text-sm font-medium">{value}</div>
    </div>
  );
}

function formatPayload(payload: unknown): string {
  if (payload === null || payload === undefined) return "No payload";
  if (typeof payload === "string") return payload;
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return String(payload);
  }
}
