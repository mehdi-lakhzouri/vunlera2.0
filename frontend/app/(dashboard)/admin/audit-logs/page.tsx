"use client";

import * as React from "react";
import {
  Activity,
  Braces,
  CalendarDays,
  Clock,
  Copy,
  Database,
  Fingerprint,
  Globe2,
  Monitor,
  Shield,
  Target,
  UserRound,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { auditLogsApi } from "@/lib/api/endpoints";
import type { AuditLogDetail, AuditLogListItem } from "@/lib/api/types";
import { RequireAdmin } from "@/components/auth/require-auth";
import type { ColumnDef } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

const RESOURCE_TYPES = [
  "AUTH",
  "USER",
  "INVITATION",
  "PASSWORD_RESET",
  "PROFILE",
  "SESSION",
];

/** Color-codes an action by its security sensitivity. */
function actionTone(action: string): string {
  if (/(FAILURE|REUSE|FORBIDDEN|DELETED|REVOKED)/.test(action))
    return "bg-red-500/10 text-red-600 border-red-500/30";
  if (/(SUSPEND|STATUS_CHANGED|RESET)/.test(action))
    return "bg-orange-500/10 text-orange-600 border-orange-500/30";
  if (/(SUCCESS|CREATED|ACCEPTED|UPDATED)/.test(action))
    return "bg-green-500/10 text-green-600 border-green-500/30";
  return "bg-muted text-muted-foreground border-border";
}

function AuditField({
  label,
  value,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon}
        {label}
      </p>
      <div className="overflow-hidden rounded-2xl border bg-muted/30 px-3 py-2 text-sm">
        {value}
      </div>
    </div>
  );
}

function AuditLogsPageInner() {
  const [rows, setRows] = React.useState<AuditLogListItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [resourceFilter, setResourceFilter] = React.useState("all");

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [selected, setSelected] = React.useState<AuditLogDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await auditLogsApi.list({
        resourceType: resourceFilter === "all" ? undefined : resourceFilter,
        limit: 100,
        sortBy: "createdAt",
        sortOrder: "desc",
      });
      setRows(data);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Failed to load audit logs.",
      );
    } finally {
      setLoading(false);
    }
  }, [resourceFilter]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function openDetail(id: string) {
    setSelectedId(id);
    setDetailLoading(true);
    setSelected(null);
    try {
      const { data } = await auditLogsApi.detail(id);
      setSelected(data);
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Failed to load event.",
      );
      setSelectedId(null);
      setSelected(null);
    } finally {
      setDetailLoading(false);
    }
  }

  const columns: ColumnDef<AuditLogListItem>[] = [
    {
      accessorKey: "createdAt",
      header: "Timestamp",
      cell: ({ row }) => (
        <div className="flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground">
          <Clock className="size-3" />
          {new Date(row.original.createdAt).toLocaleString([], {
            month: "short",
            day: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
          })}
        </div>
      ),
    },
    {
      accessorKey: "action",
      header: "Action",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={`text-xs ${actionTone(row.original.action)}`}
        >
          {row.original.action}
        </Badge>
      ),
    },
    {
      accessorKey: "resourceType",
      header: "Resource",
      cell: ({ row }) => (
        <span className="text-sm">{row.original.resourceType}</span>
      ),
    },
    {
      id: "actor",
      header: "Actor",
      cell: ({ row }) => (
        <code className="text-xs text-muted-foreground">
          {row.original.actorUserId ?? "—"}
        </code>
      ),
    },
    {
      id: "target",
      header: "Target",
      cell: ({ row }) => (
        <code className="text-xs text-muted-foreground">
          {row.original.targetUserId ?? "—"}
        </code>
      ),
    },
    {
      accessorKey: "ipAddress",
      header: "IP",
      cell: ({ row }) => (
        <code className="text-xs text-muted-foreground">
          {row.original.ipAddress ?? "—"}
        </code>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Audit logs</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Security and compliance event traceability.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Shield className="size-3.5" />
          <span>Append-only · immutable</span>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(log) => log.id}
        loading={loading}
        searchKey="action"
        searchPlaceholder="Search by action…"
        emptyType="auditLogs"
        onRowClick={(log) => openDetail(log.id)}
        toolbar={
          <Select value={resourceFilter} onValueChange={setResourceFilter}>
            <SelectTrigger className="h-9 w-[160px]">
              <SelectValue placeholder="Resource" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All resources</SelectItem>
              {RESOURCE_TYPES.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      <Sheet
        open={!!selectedId}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedId(null);
            setSelected(null);
            setDetailLoading(false);
          }
        }}
      >
        <SheetContent className="h-dvh w-full overflow-hidden p-0 sm:max-w-xl">
          {detailLoading || !selected ? (
            <div className="space-y-4 p-6">
              <SheetHeader className="p-0 pr-10">
                <SheetTitle>Audit event</SheetTitle>
                <SheetDescription>Loading…</SheetDescription>
              </SheetHeader>
              <Skeleton className="h-40 w-full" />
            </div>
          ) : (
            <div className="flex h-full flex-col">
              <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
                <div className="flex items-start gap-4">
                  <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-border">
                    <Shield className="size-7" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="truncate text-xl">
                        Audit event
                      </SheetTitle>
                      <Badge
                        variant="outline"
                        className={cn("text-xs", actionTone(selected.action))}
                      >
                        {selected.action}
                      </Badge>
                    </div>
                    <SheetDescription className="mt-1 flex items-center gap-1.5">
                      <CalendarDays className="size-3.5" />
                      <span>
                        {new Date(selected.createdAt).toLocaleString()}
                      </span>
                    </SheetDescription>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="gap-1.5 rounded-xl">
                        <Database className="size-3.5" />
                        {selected.resourceType}
                      </Badge>
                      <Badge variant="outline" className="gap-1.5 rounded-xl">
                        <Globe2 className="size-3.5" />
                        {selected.ipAddress ?? "no ip"}
                      </Badge>
                    </div>
                  </div>
                </div>
              </SheetHeader>

              <ScrollArea className="flex-1 overflow-auto">
                <div className="space-y-4 p-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <Activity className="size-4" />
                        Event summary
                      </CardTitle>
                      <CardDescription>
                        Immutable audit record captured by the backend.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-4 sm:grid-cols-2">
                      <AuditField label="Action" value={selected.action} />
                      <AuditField
                        label="Resource type"
                        value={selected.resourceType}
                      />
                      <div className="sm:col-span-2">
                        <AuditField
                          label="Event ID"
                          icon={<Fingerprint className="size-3.5" />}
                          value={
                            <div className="flex items-center justify-between gap-2">
                              <span className="truncate font-mono text-xs">
                                {selected.id}
                              </span>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                onClick={() => {
                                  void navigator.clipboard?.writeText(
                                    selected.id,
                                  );
                                  toast.success("Event ID copied.");
                                }}
                              >
                                <Copy className="size-3.5" />
                              </Button>
                            </div>
                          }
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <AuditField
                          label="Resource ID"
                          value={
                            <span className="font-mono text-xs">
                              {selected.resourceId ?? "—"}
                            </span>
                          }
                        />
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Principal context</CardTitle>
                      <CardDescription>
                        Actor and target identifiers involved in the event.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-4">
                      <AuditField
                        label="Actor"
                        icon={<UserRound className="size-3.5" />}
                        value={
                          <span className="block truncate font-mono text-xs">
                            {selected.actorUserId ?? "—"}
                          </span>
                        }
                      />
                      <AuditField
                        label="Target"
                        icon={<Target className="size-3.5" />}
                        value={
                          <span className="block truncate font-mono text-xs">
                            {selected.targetUserId ?? "—"}
                          </span>
                        }
                      />
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Request context</CardTitle>
                      <CardDescription>
                        Network and client information captured with the event.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <AuditField
                        label="IP address"
                        icon={<Globe2 className="size-3.5" />}
                        value={
                          <span className="font-mono text-xs">
                            {selected.ipAddress ?? "—"}
                          </span>
                        }
                      />
                      <AuditField
                        label="User agent"
                        icon={<Monitor className="size-3.5" />}
                        value={
                          <span className="break-words text-xs text-muted-foreground">
                            {selected.userAgent ?? "—"}
                          </span>
                        }
                      />
                      <AuditField
                        label="Timestamp"
                        icon={<Clock className="size-3.5" />}
                        value={new Date(selected.createdAt).toISOString()}
                      />
                    </CardContent>
                  </Card>

                  {selected.metadata != null && (
                    <Card>
                      <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                          <Braces className="size-4" />
                          Metadata
                        </CardTitle>
                        <CardDescription>
                          Structured event payload stored with this audit
                          record.
                        </CardDescription>
                      </CardHeader>
                      <CardContent>
                        <code className="block max-h-80 overflow-auto rounded-2xl bg-muted p-3 font-mono text-xs">
                          {JSON.stringify(selected.metadata, null, 2)}
                        </code>
                      </CardContent>
                    </Card>
                  )}
                </div>
              </ScrollArea>

              <SheetFooter className="border-t bg-background p-4">
                <div className="flex w-full items-center justify-between gap-3">
                  <div className="text-xs text-muted-foreground">
                    Append-only audit trail
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard?.writeText(
                        JSON.stringify(selected, null, 2),
                      );
                      toast.success("Audit event copied.");
                    }}
                  >
                    <Copy className="size-4" />
                    Copy event
                  </Button>
                </div>
              </SheetFooter>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

export default function AuditLogsPage() {
  return (
    <RequireAdmin>
      <AuditLogsPageInner />
    </RequireAdmin>
  );
}
