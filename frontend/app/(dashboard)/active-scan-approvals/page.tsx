"use client";

import * as React from "react";
import Link from "next/link";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ApiError } from "@/lib/api/client";
import {
  activeScanApprovalsApi,
  activeScanLaunchIntentsApi,
} from "@/lib/api/endpoints";
import type {
  ActiveScanApproval,
  ActiveScanApprovalStatus,
} from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";
import {
  Activity,
  ArrowUpRight,
  CheckCircle2,
  Clock3,
  FileCheck2,
  Eye,
  Loader2,
  MoreHorizontal,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

const STATUS_CLASS: Record<ActiveScanApprovalStatus, string> = {
  PENDING:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  APPROVED:
    "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  REJECTED: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
  REVOKED: "bg-muted text-muted-foreground",
  EXPIRED: "bg-muted text-muted-foreground",
  CONSUMED:
    "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-400",
};

const RISK_CLASS: Record<string, string> = {
  LOW: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  MEDIUM:
    "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  HIGH: "border-red-500/25 bg-red-500/10 text-red-700 dark:text-red-400",
  CRITICAL:
    "border-red-700/30 bg-red-700/10 text-red-800 dark:text-red-300",
};

const STATUS_FILTERS = [
  "all",
  "PENDING",
  "APPROVED",
  "CONSUMED",
  "REJECTED",
  "REVOKED",
  "EXPIRED",
] as const;

type StatusFilter = (typeof STATUS_FILTERS)[number];
type BusyAction = "approve" | "approve-start" | "reject" | "revoke" | "start";
type ApprovalRow = ActiveScanApproval & { searchText: string };

function errMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

function shortHash(hash: string | null | undefined) {
  return hash ? `${hash.slice(0, 10)}…` : "—";
}

function formatDate(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : "—";
}

function statusTone(status: ActiveScanApprovalStatus) {
  return STATUS_CLASS[status] ?? "bg-muted text-muted-foreground";
}

function riskTone(risk: string | null | undefined) {
  return (
    RISK_CLASS[String(risk ?? "").toUpperCase()] ??
    "bg-muted text-muted-foreground"
  );
}

function searchableApproval(approval: ActiveScanApproval): ApprovalRow {
  return {
    ...approval,
    searchText: [
      approval.id,
      approval.launchIntentId,
      approval.status,
      approval.riskLevel,
      approval.target?.name,
      approval.scope?.name,
      approval.target?.environment,
      approval.policyName,
      approval.guardrailCode,
      approval.authentication?.mode,
      approval.authentication?.profileName,
      approval.authentication?.authMethod,
      approval.intentHash,
      approval.candidateHash,
      approval.configHash,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

export default function ActiveScanApprovalsPage() {
  const { isAdmin } = useAuth();
  const [approvals, setApprovals] = React.useState<ActiveScanApproval[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [selected, setSelected] = React.useState<ActiveScanApproval | null>(
    null,
  );
  const [detail, setDetail] = React.useState<ActiveScanApproval | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [decisionReason, setDecisionReason] = React.useState("");
  const [expiresInMinutes, setExpiresInMinutes] = React.useState("60");
  const [busyAction, setBusyAction] = React.useState<BusyAction | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [statusFilter, setStatusFilter] = React.useState<StatusFilter>("all");
  const [query, setQuery] = React.useState("");

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await activeScanApprovalsApi.list();
      setApprovals(data);
    } catch (error) {
      toast.error(errMessage(error, "Could not load approvals."));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const rows = React.useMemo(() => {
    return approvals.map(searchableApproval);
  }, [approvals]);

  const filteredRows = React.useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return rows.filter((approval) => {
      if (statusFilter !== "all" && approval.status !== statusFilter) {
        return false;
      }
      if (!normalized) return true;
      return approval.searchText.toLowerCase().includes(normalized);
    });
  }, [query, rows, statusFilter]);

  const pendingCount = approvals.filter(
    (approval) => approval.status === "PENDING",
  ).length;
  const approvedCount = approvals.filter(
    (approval) => approval.status === "APPROVED",
  ).length;
  const consumedCount = approvals.filter(
    (approval) => approval.status === "CONSUMED",
  ).length;
  const attentionCount = approvals.filter((approval) =>
    ["REJECTED", "REVOKED", "EXPIRED"].includes(approval.status),
  ).length;

  async function openDetail(approval: ActiveScanApproval) {
    setSelected(approval);
    setDetail(approval);
    setDetailLoading(true);
    setDecisionReason("");
    setExpiresInMinutes("60");
    try {
      const { data } = await activeScanApprovalsApi.detail(approval.id);
      setSelected(data);
      setDetail(data);
    } catch (error) {
      toast.error(errMessage(error, "Could not load the approval detail."));
    } finally {
      setDetailLoading(false);
    }
  }

  async function decide(
    approval: ActiveScanApproval,
    action: "approve" | "reject" | "revoke",
    options: { startAfterApproval?: boolean; useSheetReason?: boolean } = {},
  ) {
    const actionKey: BusyAction =
      action === "approve" && options.startAfterApproval
        ? "approve-start"
        : action;
    setBusyAction(actionKey);
    setBusyId(approval.id);
    try {
      const body: { decisionReason?: string; expiresInMinutes?: number } = {
        decisionReason:
          options.useSheetReason && decisionReason.trim()
            ? decisionReason.trim()
            : undefined,
      };
      if (action === "approve") {
        const mins = Number(expiresInMinutes);
        body.expiresInMinutes = Number.isFinite(mins) && mins > 0 ? mins : 60;
      }

      const { data: updated } = await activeScanApprovalsApi[action](
        approval.id,
        body,
      );

      if (action === "approve" && options.startAfterApproval) {
        try {
          const scan = await executeApprovedIntent(updated);
          toast.success(`Approved and queued scan ${scan.id}.`);
          closeSheet();
        } catch (error) {
          toast.error(
            errMessage(
              error,
              "Approval succeeded, but the scan did not start.",
            ),
          );
          setSelected(updated);
          setDetail(updated);
        }
      } else {
        toast.success(
          action === "approve"
            ? "Approval accepted."
            : action === "reject"
              ? "Approval rejected."
              : "Approval revoked.",
        );
        closeSheet();
      }
      await load();
    } catch (error) {
      toast.error(errMessage(error, `Could not ${action} the approval.`));
    } finally {
      setBusyAction(null);
      setBusyId(null);
    }
  }

  async function startScan(approval: ActiveScanApproval) {
    setBusyAction("start");
    setBusyId(approval.id);
    try {
      const scan = await executeApprovedIntent(approval);
      toast.success(`Queued Active Scan ${scan.id}.`);
      closeSheet();
      await load();
    } catch (error) {
      toast.error(errMessage(error, "Could not start the approved scan."));
    } finally {
      setBusyAction(null);
      setBusyId(null);
    }
  }

  async function executeApprovedIntent(approval: ActiveScanApproval) {
    if (!approval.launchIntentId) {
      throw new Error("This approval is not attached to a launch intent.");
    }
    const { data } = await activeScanLaunchIntentsApi.execute(
      approval.launchIntentId,
      { approvalId: approval.id },
    );
    return data;
  }

  function closeSheet() {
    setSelected(null);
    setDetail(null);
    setDetailLoading(false);
    setDecisionReason("");
  }

  const columns: ColumnDef<ApprovalRow>[] = [
    {
      accessorKey: "id",
      header: "Approval",
      cell: ({ row }) => (
        <div className="min-w-0">
          <button
            type="button"
            data-no-row-click
            className="block max-w-[220px] truncate font-mono text-sm font-medium hover:underline"
            onClick={() => void openDetail(row.original)}
          >
            {row.original.id}
          </button>
          <p className="max-w-[220px] truncate font-mono text-xs text-muted-foreground">
            intent {row.original.launchIntentId ?? "—"}
          </p>
        </div>
      ),
    },
    {
      id: "target",
      header: "Target / Scope",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="max-w-[220px] truncate text-sm font-medium">
            {row.original.target?.name ?? "Unknown target"}
          </div>
          <p className="max-w-[220px] truncate text-xs text-muted-foreground">
            {row.original.scope?.name ?? "No scope"} ·{" "}
            {row.original.target?.environment ?? "—"}
          </p>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge variant="outline" className={cn("text-xs", statusTone(row.original.status))}>
          {row.original.status}
        </Badge>
      ),
    },
    {
      accessorKey: "riskLevel",
      header: "Risk",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={cn("text-xs", riskTone(row.original.riskLevel))}
        >
          {row.original.riskLevel ?? "—"}
        </Badge>
      ),
    },
    {
      id: "policy",
      header: "Policy / Guardrail",
      enableSorting: false,
      cell: ({ row }) => (
        <div className="min-w-0">
          <div className="max-w-[170px] truncate text-sm">
            {row.original.policyName ?? "—"}
          </div>
          <p className="max-w-[170px] truncate text-xs text-muted-foreground">
            {row.original.guardrailCode ?? "—"}
          </p>
          <Badge
            variant="outline"
            className={cn(
              "mt-1 text-[10px]",
              row.original.authentication?.mode === "PROFILE"
                ? "border-green-500/30 bg-green-500/10 text-green-600"
                : "bg-muted text-muted-foreground",
            )}
          >
            {row.original.authentication?.mode === "PROFILE"
              ? "AUTH PROFILE"
              : "ANONYMOUS"}
          </Badge>
        </div>
      ),
    },
    {
      accessorKey: "candidateCount",
      header: "Candidates",
      cell: ({ row }) => (
        <span className="text-sm tabular-nums">
          {row.original.candidateCount}
        </span>
      ),
    },
    {
      accessorKey: "requestedAt",
      header: "Requested",
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.original.requestedAt).toLocaleString()}
        </span>
      ),
    },
    {
      id: "actions",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => {
        const approval = row.original;
        return (
          <div
            data-no-row-click
            className="text-right"
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={busyId === approval.id}
                  aria-label={`Actions for approval ${approval.id}`}
                >
                  {busyId === approval.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MoreHorizontal className="size-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void openDetail(approval)}>
                  <Eye className="size-4" /> Review details
                </DropdownMenuItem>
                {isAdmin && approval.status === "PENDING" && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onSelect={() =>
                        void decide(approval, "approve", {
                          startAfterApproval: true,
                        })
                      }
                    >
                      <Play className="size-4" /> Approve & start
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => void decide(approval, "approve")}
                    >
                      <CheckCircle2 className="size-4" /> Approve only
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => void decide(approval, "reject")}
                    >
                      <XCircle className="size-4" /> Reject
                    </DropdownMenuItem>
                  </>
                )}
                {isAdmin && approval.status === "APPROVED" && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => void startScan(approval)}>
                      <Play className="size-4" /> Start scan
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => void decide(approval, "revoke")}
                    >
                      <XCircle className="size-4" /> Revoke
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  const activeDetail = detail ?? selected;

  return (
    <div className="space-y-6">

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Active Scan approvals
          </h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Review, approve, and launch immutable Active Scan requests.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void load()}>
          <RefreshCw className="size-4" /> Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard
          title="Pending"
          value={pendingCount}
          description="Awaiting admin decision"
          icon={<Clock3 className="size-4" />}
        />
        <MetricCard
          title="Approved"
          value={approvedCount}
          description="Ready to execute"
          icon={<CheckCircle2 className="size-4" />}
        />
        <MetricCard
          title="Consumed"
          value={consumedCount}
          description="Scan started"
          icon={<Activity className="size-4" />}
        />
        <MetricCard
          title="Attention"
          value={attentionCount}
          description="Rejected, revoked, expired"
          icon={<TriangleAlert className="size-4" />}
        />
      </div>

      <Card className="animate-fade-in-up bg-card/80 shadow-sm">
        <CardContent className="p-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search approvals by target, policy, risk..."
                className="h-10 pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={statusFilter}
                onValueChange={(value) => setStatusFilter(value as StatusFilter)}
              >
                <SelectTrigger className="h-10 w-[156px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_FILTERS.map((status) => (
                    <SelectItem key={status} value={status}>
                      {status === "all" ? "All statuses" : status}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>
              {loading
                ? "Loading approvals..."
                : `${filteredRows.length} of ${rows.length} approval(s)`}
            </span>
            <span className="hidden sm:inline">
              Table view keeps sorting, columns, row details, and approval
              actions.
            </span>
          </div>
        </CardContent>
      </Card>

      <DataTable
        columns={columns}
        data={filteredRows}
        getRowId={(row) => row.id}
        loading={loading}
        emptyType="approvals"
        onRowClick={(row) => void openDetail(row)}
        bulkActions={
          isAdmin
            ? (selectedRows) => {
                const pending = selectedRows.filter(
                  (approval) => approval.status === "PENDING",
                );
                return (
                  <div className="flex items-center gap-2 rounded-2xl border bg-background px-2 py-1 shadow-sm">
                    <Badge variant="secondary" className="rounded-xl">
                      {selectedRows.length} selected
                    </Badge>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8"
                      disabled={pending.length !== 1 || busyId != null}
                      onClick={() => {
                        const approval = pending[0];
                        if (approval) void openDetail(approval);
                      }}
                    >
                      <Eye className="size-4" /> Review
                    </Button>
                  </div>
                );
              }
            : undefined
        }
          />

      <Sheet
        open={selected != null}
        onOpenChange={(open) => {
          if (!open) closeSheet();
        }}
      >
        <SheetContent className="h-dvh w-full overflow-hidden p-0 sm:max-w-xl">
          {selected && activeDetail && (
            <>
              <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
                <div className="flex items-start gap-4">
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                    <ShieldAlert className="size-7" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="truncate text-xl">
                        Approval decision
                      </SheetTitle>
                      <Badge
                        variant="outline"
                        className={cn(
                          "shrink-0 text-xs",
                          statusTone(activeDetail.status),
                        )}
                      >
                        {activeDetail.status}
                      </Badge>
                    </div>
                    <SheetDescription className="mt-1 truncate font-mono text-xs">
                      {activeDetail.id}
                    </SheetDescription>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge
                        variant="outline"
                        className={cn(
                          "max-w-36 truncate text-xs",
                          riskTone(activeDetail.riskLevel),
                        )}
                      >
                        {activeDetail.riskLevel ?? "risk —"}
                      </Badge>
                      <Badge variant="outline" className="max-w-44 truncate text-xs">
                        {activeDetail.target?.name ?? "Unknown target"}
                      </Badge>
                      <Badge variant="outline" className="max-w-44 truncate text-xs">
                        {activeDetail.scope?.name ?? "No scope"}
                      </Badge>
                    </div>
                  </div>
                </div>
              </SheetHeader>

              <ScrollArea className="min-h-0 flex-1">
                {detailLoading ? (
                  <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
                    <Loader2 className="size-4 animate-spin" /> Loading detail…
                  </div>
                ) : (
                  <div className="space-y-5 p-6">
                    <Tabs defaultValue="overview" className="w-full min-w-0">
                      <TabsList className="grid h-9 w-full min-w-0 grid-cols-3">
                        <TabsTrigger
                          value="overview"
                          className="min-w-0 px-2 text-xs sm:text-sm"
                        >
                          <span className="truncate">Overview</span>
                        </TabsTrigger>
                        <TabsTrigger
                          value="evidence"
                          className="min-w-0 px-2 text-xs sm:text-sm"
                        >
                          <span className="truncate">Evidence</span>
                        </TabsTrigger>
                        <TabsTrigger
                          value="decision"
                          className="min-w-0 px-2 text-xs sm:text-sm"
                        >
                          <span className="truncate">Decision</span>
                        </TabsTrigger>
                      </TabsList>

                      <TabsContent value="overview" className="mt-4 space-y-4">
                        <Card>
                          <CardHeader>
                            <CardTitle className="flex items-center gap-2">
                              <ShieldAlert className="size-4" />
                              Approval brief
                            </CardTitle>
                            <CardDescription>
                              Scope, policy, and one-time execution status.
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="grid gap-4 sm:grid-cols-2">
                            <SheetDetailField
                              label="Risk"
                              value={activeDetail.riskLevel ?? "—"}
                              badgeClassName={riskTone(activeDetail.riskLevel)}
                            />
                            <SheetDetailField
                              label="Environment"
                              value={activeDetail.target?.environment ?? "—"}
                            />
                            <SheetDetailField
                              label="Policy"
                              value={activeDetail.policyName ?? "—"}
                            />
                            <SheetDetailField
                              label="Guardrail"
                              value={activeDetail.guardrailCode ?? "—"}
                            />
                            <SheetDetailField
                              label="Authentication"
                              value={
                                activeDetail.authentication?.mode === "PROFILE"
                                  ? `${activeDetail.authentication.profileName ?? "Profile"} · ${
                                      activeDetail.authentication.authMethod ??
                                      "method"
                                    }`
                                  : "Anonymous"
                              }
                              badgeClassName={
                                activeDetail.authentication?.mode === "PROFILE"
                                  ? "border-green-500/30 bg-green-500/10 text-green-600"
                                  : "bg-muted text-muted-foreground"
                              }
                            />
                          </CardContent>
                        </Card>

                        <Card>
                          <CardHeader>
                            <CardTitle>Runtime package</CardTitle>
                            <CardDescription>
                              Limits and ZAP execution configuration.
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="grid gap-3">
                            <KeyValue
                              label="Attack strength"
                              value={activeDetail.configSummary?.attackStrength}
                            />
                            <KeyValue
                              label="Alert threshold"
                              value={activeDetail.configSummary?.alertThreshold}
                            />
                            <KeyValue
                              label="Duration"
                              value={
                                activeDetail.configSummary
                                  ? `${activeDetail.configSummary.scanDurationMinutes} min scan · ${activeDetail.configSummary.ruleDurationMinutes} min/rule`
                                  : "—"
                              }
                            />
                            <KeyValue
                              label="Rate"
                              value={
                                activeDetail.configSummary
                                  ? `${activeDetail.configSummary.requestsPerSecond} rps · ${activeDetail.configSummary.threadsPerHost} threads/host`
                                  : "—"
                              }
                            />
                            <KeyValue
                              label="Methods"
                              value={
                                activeDetail.configSummary?.httpMethods?.join(
                                  ", ",
                                ) ?? "—"
                              }
                            />
                            <KeyValue
                              label="Input vectors"
                              value={
                                activeDetail.configSummary?.inputVectors?.join(
                                  ", ",
                                ) ?? "—"
                              }
                            />
                            <KeyValue
                              label="Authentication"
                              value={
                                activeDetail.configSummary?.authentication
                                  ?.mode === "PROFILE"
                                  ? `${activeDetail.configSummary.authentication.profileName ?? "Profile"} · ${
                                      activeDetail.configSummary.authentication
                                        .authMethod ?? "method"
                                    }`
                                  : "Anonymous"
                              }
                            />
                          </CardContent>
                        </Card>
                      </TabsContent>

                      <TabsContent value="evidence" className="mt-4 space-y-4">
                        <Card className="overflow-hidden border-sky-500/25 bg-gradient-to-br from-sky-500/10 via-background to-background">
                          <CardHeader className="pb-3">
                            <CardTitle className="flex items-center gap-2">
                              <span className="flex size-8 items-center justify-center rounded-2xl bg-sky-500/15 text-sky-700 dark:text-sky-300">
                                <FileCheck2 className="size-4" />
                              </span>
                              Candidate evidence
                            </CardTitle>
                            <CardDescription>
                              Frozen candidates and immutable hashes.
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="min-w-0 space-y-4">
                            <div className="grid min-w-0 gap-3 sm:grid-cols-3">
                              <EvidenceStat
                                label="Candidates"
                                value={String(
                                  activeDetail.candidate?.count ??
                                    activeDetail.candidateCount,
                                )}
                                tone="sky"
                              />
                              <EvidenceStat
                                label="Candidate hash"
                                value={shortHash(activeDetail.candidateHash)}
                                tone="violet"
                                mono
                              />
                              <EvidenceStat
                                label="Config hash"
                                value={shortHash(activeDetail.configHash)}
                                tone="emerald"
                                mono
                              />
                            </div>
                            {activeDetail.candidate?.preview?.length ? (
                              <div className="min-w-0 overflow-hidden rounded-2xl border border-sky-500/20 bg-background/80 shadow-sm">
                                <div className="border-b bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-700 dark:text-sky-300">
                                  Frozen candidate preview
                                </div>
                                <ul className="max-h-56 min-w-0 space-y-1 overflow-y-auto p-3 font-mono text-xs">
                                  {activeDetail.candidate.preview.map(
                                    (url, index) => (
                                      <li
                                        key={`${url}-${index}`}
                                        className="min-w-0 rounded-xl bg-muted/30 px-2 py-1.5"
                                      >
                                        <span className="break-all">{url}</span>
                                      </li>
                                    ),
                                  )}
                                  {activeDetail.candidate.truncated && (
                                    <li className="px-2 py-1.5 text-muted-foreground">
                                      …
                                    </li>
                                  )}
                                </ul>
                              </div>
                            ) : (
                              <p className="rounded-2xl border border-dashed bg-background/70 p-4 text-sm text-muted-foreground">
                                No preview is attached to this approval.
                              </p>
                            )}
                          </CardContent>
                        </Card>

                        <Card>
                          <CardHeader>
                            <CardTitle>Integrity</CardTitle>
                            <CardDescription>
                              Identifiers used for the approval guard.
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="grid gap-3">
                            <KeyValue label="Approval" value={activeDetail.id} mono />
                            <KeyValue
                              label="Intent"
                              value={activeDetail.launchIntentId ?? "—"}
                              mono
                            />
                            <KeyValue
                              label="Intent hash"
                              value={shortHash(activeDetail.intentHash)}
                              mono
                            />
                          </CardContent>
                        </Card>
                      </TabsContent>

                      <TabsContent value="decision" className="mt-4 space-y-4">
                        <Card>
                          <CardHeader>
                            <CardTitle>Decision flow</CardTitle>
                            <CardDescription>
                              Lifecycle timestamps for this approval.
                            </CardDescription>
                          </CardHeader>
                          <CardContent className="space-y-2">
                            <TimelineRow
                              icon={<Clock3 className="size-4" />}
                              label="Requested"
                              value={formatDate(activeDetail.requestedAt)}
                              active
                            />
                            <TimelineRow
                              icon={<CheckCircle2 className="size-4" />}
                              label="Admin decision"
                              value={formatDate(activeDetail.decidedAt)}
                              active={Boolean(activeDetail.decidedAt)}
                            />
                            <TimelineRow
                              icon={<Play className="size-4" />}
                              label="Execution"
                              value={
                                activeDetail.consumedAt
                                  ? formatDate(activeDetail.consumedAt)
                                  : "Starts after approval"
                              }
                              active={Boolean(activeDetail.consumedAt)}
                            />
                          </CardContent>
                        </Card>

                        <Card>
                          <CardHeader>
                            <CardTitle>Requester justification</CardTitle>
                            <CardDescription>
                              Reason captured when the launch intent was
                              requested.
                            </CardDescription>
                          </CardHeader>
                          <CardContent>
                            <p className="whitespace-pre-wrap text-sm leading-6">
                              {activeDetail.justification || (
                                <span className="text-muted-foreground">
                                  No justification provided.
                                </span>
                              )}
                            </p>
                          </CardContent>
                        </Card>

                        {isAdmin && activeDetail.status === "PENDING" && (
                          <Card>
                            <CardHeader>
                              <CardTitle>Admin decision</CardTitle>
                              <CardDescription>
                                Add a decision note before approving or
                                rejecting.
                              </CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-3">
                              <div className="space-y-1.5">
                                <Label htmlFor="reason">Decision reason</Label>
                                <Textarea
                                  id="reason"
                                  value={decisionReason}
                                  onChange={(event) =>
                                    setDecisionReason(event.target.value)
                                  }
                                  placeholder="Change window, ticket reference, lab confirmation…"
                                />
                              </div>
                              <div className="space-y-1.5">
                                <Label htmlFor="ttl">Approval TTL minutes</Label>
                                <Input
                                  id="ttl"
                                  type="number"
                                  min={1}
                                  max={1440}
                                  value={expiresInMinutes}
                                  onChange={(event) =>
                                    setExpiresInMinutes(event.target.value)
                                  }
                                />
                              </div>
                            </CardContent>
                          </Card>
                        )}
                      </TabsContent>
                    </Tabs>
                  </div>
                )}
              </ScrollArea>

              <SheetFooter className="border-t bg-background p-4">
                <div className="flex w-full flex-col gap-2 sm:flex-row">
                  <Button variant="outline" className="flex-1" onClick={closeSheet}>
                    Close
                  </Button>

                  {isAdmin && activeDetail.status === "PENDING" && (
                    <>
                      <Button
                        variant="outline"
                        className="flex-1"
                        disabled={busyAction != null}
                        onClick={() =>
                          void decide(activeDetail, "reject", {
                            useSheetReason: true,
                          })
                        }
                      >
                        {busyAction === "reject" ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <XCircle className="size-4" />
                        )}
                        Reject
                      </Button>
                      <Button
                        className="flex-1"
                        disabled={busyAction != null || !activeDetail.launchIntentId}
                        onClick={() =>
                          void decide(activeDetail, "approve", {
                            startAfterApproval: true,
                            useSheetReason: true,
                          })
                        }
                      >
                        {busyAction === "approve-start" ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Play className="size-4" />
                        )}
                        Approve & start
                      </Button>
                    </>
                  )}

                  {isAdmin && activeDetail.status === "APPROVED" && (
                    <>
                      <Button
                        variant="outline"
                        className="flex-1"
                        disabled={busyAction != null}
                        onClick={() => void decide(activeDetail, "revoke")}
                      >
                        Revoke
                      </Button>
                      <Button
                        className="flex-1"
                        disabled={busyAction != null || !activeDetail.launchIntentId}
                        onClick={() => void startScan(activeDetail)}
                      >
                        {busyAction === "start" ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Play className="size-4" />
                        )}
                        Start scan
                      </Button>
                    </>
                  )}

                  {activeDetail.status === "CONSUMED" && (
                    <Button asChild variant="outline" className="flex-1">
                      <Link href="/scans">
                        View scans <ArrowUpRight className="size-4" />
                      </Link>
                    </Button>
                  )}
                </div>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function SheetDetailField({
  label,
  value,
  badgeClassName,
}: {
  label: string;
  value: string;
  badgeClassName?: string;
}) {
  return (
    <div className="min-w-0 rounded-2xl border bg-muted/25 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      {badgeClassName ? (
        <Badge
          variant="outline"
          className={cn("mt-1 max-w-full truncate text-xs", badgeClassName)}
        >
          {value}
        </Badge>
      ) : (
        <div className="mt-1 truncate text-sm font-medium">{value}</div>
      )}
    </div>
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
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            {value}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {icon}
        </span>
      </CardContent>
    </Card>
  );
}

function EvidenceStat({
  label,
  value,
  tone,
  mono,
}: {
  label: string;
  value: string;
  tone: "sky" | "violet" | "emerald";
  mono?: boolean;
}) {
  const toneClass = {
    sky: "border-sky-500/25 bg-sky-500/10 text-sky-700 dark:text-sky-300",
    violet:
      "border-violet-500/25 bg-violet-500/10 text-violet-700 dark:text-violet-300",
    emerald:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  }[tone];

  return (
    <div className={cn("min-w-0 rounded-2xl border p-3", toneClass)}>
      <p className="truncate text-xs font-medium opacity-80">{label}</p>
      <p
        className={cn(
          "mt-1 truncate text-sm font-semibold",
          mono && "font-mono text-xs",
        )}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}

function TimelineRow({
  icon,
  label,
  value,
  active,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  active?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border bg-muted/25 px-3 py-2">
      <div
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full border",
          active ? "bg-primary/10 text-primary" : "text-muted-foreground",
        )}
      >
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-medium">{value}</p>
      </div>
    </div>
  );
}

function KeyValue({
  label,
  value,
  mono,
}: {
  label: string;
  value: string | number | null | undefined;
  mono?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-start justify-between gap-3">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span
        className={cn(
          "min-w-0 truncate text-right font-medium",
          mono && "font-mono text-xs",
        )}
      >
        {value ?? "—"}
      </span>
    </div>
  );
}
