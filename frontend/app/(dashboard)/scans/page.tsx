"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { ColumnDef } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { EmptyState } from "@/components/shared/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError } from "@/lib/api/client";
import { scanExecutionsApi } from "@/lib/api/endpoints";
import type {
  FindingRisk,
  ScanExecution,
  ScanExecutionStatus,
} from "@/lib/api/types";
import {
  formatScanStatusLabel,
  RUNNING_SCAN_STATUSES,
  SCAN_STATUS_BADGE_CLASS,
  SCAN_STATUS_OPTIONS,
} from "@/lib/scans/status";
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertCircle,
  Bug,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  CircleCheck,
  Eye,
  LayoutGrid,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  ScanLine,
  Search,
  StopCircle,
  Table2,
  TriangleAlert,
  X,
} from "lucide-react";
import { toast } from "sonner";

const RISK_ORDER: FindingRisk[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];
type ScanViewMode = "table" | "cards";

const RISK_BADGE_CLASS: Record<FindingRisk, string> = {
  CRITICAL: "border-red-500/40 bg-red-500/10 text-red-600",
  HIGH: "border-orange-500/40 bg-orange-500/10 text-orange-600",
  MEDIUM: "border-yellow-500/40 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
  LOW: "border-blue-500/40 bg-blue-500/10 text-blue-600",
  INFO: "bg-muted text-muted-foreground",
};

function errMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function riskCount(scan: ScanExecution, risk: FindingRisk) {
  const summary = scan.riskSummary as Partial<Record<FindingRisk, number>>;
  return Number(summary?.[risk] ?? 0);
}

export default function ScansPage() {
  const router = useRouter();
  const [scans, setScans] = React.useState<ScanExecution[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [status, setStatus] = React.useState<ScanExecutionStatus | "ALL">("ALL");
  const [projectId, setProjectId] = React.useState("");
  const [targetId, setTargetId] = React.useState("");
  const [from, setFrom] = React.useState("");
  const [to, setTo] = React.useState("");
  const [viewMode, setViewMode] = React.useState<ScanViewMode>("table");
  const [cardQuery, setCardQuery] = React.useState("");
  const [cancellingId, setCancellingId] = React.useState<string | null>(null);

  const hasFilters = status !== "ALL" || projectId.trim() !== "" || targetId.trim() !== "" || from !== "" || to !== "";

  function clearFilters() {
    setStatus("ALL");
    setProjectId("");
    setTargetId("");
    setFrom("");
    setTo("");
  }

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const response = await scanExecutionsApi.list({
        projectId: projectId.trim() || undefined,
        targetId: targetId.trim() || undefined,
        status: status === "ALL" ? undefined : status,
        from: from ? new Date(from).toISOString() : undefined,
        to: to ? new Date(to).toISOString() : undefined,
        limit: 100,
      });
      setScans(response.data);
    } catch (error) {
      toast.error(errMessage(error, "Could not load scans."));
    } finally {
      setLoading(false);
    }
  }, [from, projectId, status, targetId, to]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function cancelScan(scan: ScanExecution) {
    setCancellingId(scan.id);
    try {
      await scanExecutionsApi.cancel(scan.id);
      toast.success("Cancellation requested.");
      void load();
    } catch (error) {
      toast.error(errMessage(error, "Could not cancel scan."));
    } finally {
      setCancellingId(null);
    }
  }

  const runningCount = scans.filter((scan) =>
    RUNNING_SCAN_STATUSES.has(scan.status),
  ).length;
  const completedCount = scans.filter((scan) => scan.status === "COMPLETED").length;
  const failedCount = scans.filter((scan) =>
    ["FAILED", "TIMEOUT"].includes(scan.status),
  ).length;
  const findingsCount = scans.reduce((sum, scan) => sum + scan.findingsCount, 0);
  const cardScans = React.useMemo(() => {
    const normalized = cardQuery.trim().toLowerCase();
    if (!normalized) return scans;
    return scans.filter((scan) =>
      [
        scan.id,
        scan.target.name,
        scan.scope.name,
        scan.scanProfile.name,
        scan.status,
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
    );
  }, [cardQuery, scans]);

  const columns: ColumnDef<ScanExecution>[] = [
    {
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={table.getIsAllPageRowsSelected()}
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all scans"
        />
      ),
      cell: ({ row }) => (
        <div data-no-row-click>
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
            aria-label={`Select scan ${row.original.id}`}
          />
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
    },
    {
      accessorKey: "id",
      header: "Scan",
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="font-mono text-xs font-medium">{row.original.id}</p>
          <p className="truncate text-xs text-muted-foreground">
            {row.original.scanProfile.name}
          </p>
          <div className="mt-1 flex flex-wrap gap-1">
            <ScanModeBadge scan={row.original} />
            <ScanAuthBadge scan={row.original} />
          </div>
        </div>
      ),
    },
    {
      accessorKey: "target",
      header: "Target",
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[220px]">
          <p className="truncate text-sm font-medium">{row.original.target.name}</p>
          <p className="truncate text-xs text-muted-foreground">
            {row.original.scope.name}
          </p>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <ScanStatusBadge status={row.original.status} />,
    },
    {
      accessorKey: "progress",
      header: "Progress",
      cell: ({ row }) => (
        <div className="min-w-[80px] max-w-[120px] space-y-1">
          <Progress value={row.original.progress} className="h-1.5" />
          <p className="text-right text-xs tabular-nums text-muted-foreground">
            {row.original.progress}%
          </p>
        </div>
      ),
    },
    {
      accessorKey: "findingsCount",
      header: "Findings",
      cell: ({ row }) => {
        const nonZero = RISK_ORDER.slice(0, 4).filter(
          (risk) => riskCount(row.original, risk) > 0,
        );
        return (
          <div className="space-y-1.5">
            <p className="text-sm font-semibold tabular-nums">
              {row.original.findingsCount}
            </p>
            {nonZero.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {nonZero.map((risk) => (
                  <Badge
                    key={risk}
                    variant="outline"
                    className={cn("text-[10px] font-medium", RISK_BADGE_CLASS[risk])}
                  >
                    {risk[0]} {riskCount(row.original, risk)}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        );
      },
    },
    {
      accessorKey: "requestedBy",
      header: "Started by",
      cell: ({ row }) => (
        <span className="text-sm">
          {row.original.requestedBy?.displayName ?? "System"}
        </span>
      ),
    },
    {
      accessorKey: "queuedAt",
      header: "Queued",
      cell: ({ row }) => (
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <CalendarClock className="size-3.5" />
          {formatDate(row.original.queuedAt)}
        </div>
      ),
    },
    {
      id: "actions",
      cell: ({ row }) => (
        <div data-no-row-click>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Open scan actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => router.push(`/scans/${row.original.id}`)}>
                <Eye className="size-4" />
                View details
              </DropdownMenuItem>
              {RUNNING_SCAN_STATUSES.has(row.original.status) && (
                <DropdownMenuItem
                  className="text-destructive"
                  disabled={cancellingId === row.original.id}
                  onClick={() => cancelScan(row.original)}
                >
                  {cancellingId === row.original.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <StopCircle className="size-4" />
                  )}
                  Cancel scan
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  const filterControls = (
    <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
      <Select
        value={status}
        onValueChange={(value) => setStatus(value as ScanExecutionStatus | "ALL")}
      >
        <SelectTrigger className="h-9 w-full sm:w-[160px]">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="ALL">All statuses</SelectItem>
          {SCAN_STATUS_OPTIONS.map((item) => (
            <SelectItem key={item} value={item}>
              {formatScanStatusLabel(item)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={projectId}
          onChange={(event) => setProjectId(event.target.value)}
          placeholder="Project id"
          className="h-9 w-[140px] font-mono text-xs"
        />
        <Input
          value={targetId}
          onChange={(event) => setTargetId(event.target.value)}
          placeholder="Target id"
          className="h-9 w-[140px] font-mono text-xs"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5">
          <span className="shrink-0 text-xs text-muted-foreground">From</span>
          <Input
            type="date"
            value={from}
            onChange={(event) => setFrom(event.target.value)}
            className="h-9 w-[140px]"
            aria-label="Filter scans from date"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <span className="shrink-0 text-xs text-muted-foreground">To</span>
          <Input
            type="date"
            value={to}
            onChange={(event) => setTo(event.target.value)}
            className="h-9 w-[140px]"
            aria-label="Filter scans to date"
          />
        </div>
      </div>

      {hasFilters && (
        <Button
          variant="ghost"
          size="sm"
          className="h-9 gap-1.5 text-muted-foreground hover:text-foreground"
          onClick={clearFilters}
        >
          <X className="size-3.5" />
          Clear
        </Button>
      )}
    </div>
  );

  const viewToggle = (
    <ToggleGroup
      type="single"
      value={viewMode}
      onValueChange={(value) => value && setViewMode(value as ScanViewMode)}
      variant="outline"
      size="sm"
      spacing={0}
      aria-label="Scans view"
      className="rounded-2xl"
    >
      <ToggleGroupItem value="table" className="h-9 gap-1.5" aria-label="Table view">
        <Table2 className="size-4" />
        <span className="hidden sm:inline">Table</span>
      </ToggleGroupItem>
      <ToggleGroupItem value="cards" className="h-9 gap-1.5" aria-label="Cards view">
        <LayoutGrid className="size-4" />
        <span className="hidden sm:inline">Cards</span>
      </ToggleGroupItem>
    </ToggleGroup>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Scans</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Monitor passive safe scan execution, progress, logs, and imported findings.
          </p>
        </div>
        <Button variant="outline" size="sm" disabled={loading} onClick={load}>
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <RefreshCw className="size-4" />
          )}
          Refresh
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-4">
        <MetricCard
          title="Running"
          value={runningCount}
          description="Active executions"
          icon={<Activity className="size-4" />}
        />
        <MetricCard
          title="Completed"
          value={completedCount}
          description="Finished scans"
          icon={<CircleCheck className="size-4" />}
        />
        <MetricCard
          title="Attention"
          value={failedCount}
          description="Failed or timed out"
          icon={<TriangleAlert className="size-4" />}
        />
        <MetricCard
          title="Findings"
          value={findingsCount}
          description="Imported alerts"
          icon={<Bug className="size-4" />}
        />
      </div>

      {failedCount > 0 && (
        <Alert className="border-yellow-500/30 bg-yellow-500/5">
          <AlertCircle className="size-4 text-yellow-600" />
          <AlertTitle>Some scans need attention</AlertTitle>
          <AlertDescription>
            Open the scan details to inspect worker logs and the ZAP plan snapshot.
          </AlertDescription>
        </Alert>
      )}

      {viewMode === "table" ? (
        <DataTable
          columns={columns}
          data={scans}
          loading={loading}
          searchKey="id"
          searchPlaceholder="Search scan id..."
          emptyType="scans"
          getRowId={(scan) => scan.id}
          onRowClick={(scan) => router.push(`/scans/${scan.id}`)}
          toolbar={
            <>
              {filterControls}
              {viewToggle}
            </>
          }
        />
      ) : (
        <div className="space-y-3">
          <Card className="bg-card/80 shadow-sm">
            <CardContent className="p-3">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
                <div className="relative min-w-0 flex-1">
                  <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={cardQuery}
                    onChange={(event) => setCardQuery(event.target.value)}
                    placeholder="Search scans by id, target, scope..."
                    className="h-9 pl-9"
                  />
                </div>
                {filterControls}
                {viewToggle}
              </div>
            </CardContent>
          </Card>
          <ScanCardsView
            scans={cardScans}
            loading={loading}
            cancellingId={cancellingId}
            onCancel={cancelScan}
            onOpen={(scan) => router.push(`/scans/${scan.id}`)}
          />
        </div>
      )}
    </div>
  );
}

function ScanStatusBadge({ status }: { status: ScanExecutionStatus }) {
  return (
    <Badge
      variant="outline"
      className={cn("whitespace-nowrap text-xs", SCAN_STATUS_BADGE_CLASS[status])}
    >
      {formatScanStatusLabel(status)}
    </Badge>
  );
}

function ScanModeBadge({ scan }: { scan: ScanExecution }) {
  return (
    <Badge variant="outline" className="text-[10px]">
      {scan.activeScan ? "ACTIVE" : "PASSIVE"}
    </Badge>
  );
}

function ScanAuthBadge({ scan }: { scan: ScanExecution }) {
  if (scan.authenticatedScan?.authProven) {
    return (
      <Badge
        variant="outline"
        className="border-green-500/30 bg-green-500/10 text-[10px] text-green-600"
      >
        AUTHENTICATED
      </Badge>
    );
  }
  if (scan.authenticatedScan?.profileAttached) {
    return (
      <Badge
        variant="outline"
        className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400"
      >
        AUTH UNPROVEN
      </Badge>
    );
  }
  return (
    <Badge
      variant="outline"
      className="bg-muted text-[10px] text-muted-foreground"
    >
      ANONYMOUS
    </Badge>
  );
}

function ScanCardsView({
  scans,
  loading,
  cancellingId,
  onCancel,
  onOpen,
}: {
  scans: ScanExecution[];
  loading: boolean;
  cancellingId: string | null;
  onCancel: (scan: ScanExecution) => void | Promise<void>;
  onOpen: (scan: ScanExecution) => void;
}) {
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(9);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Card key={index} className="animate-fade-in-up">
            <CardHeader>
              <Skeleton className="h-10 w-10 rounded-2xl" />
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-32" />
            </CardHeader>
            <CardContent className="space-y-4">
              <Skeleton className="h-5 w-24" />
              <Skeleton className="h-2 w-full" />
              <Skeleton className="h-10 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (scans.length === 0) {
    return <EmptyState type="scans" />;
  }

  const pageCount = Math.max(1, Math.ceil(scans.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pagedScans = scans.slice(safePage * pageSize, (safePage + 1) * pageSize);

  return (
    <div className="space-y-4">
      <div className="stagger-pop grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {pagedScans.map((scan) => {
          const nonZeroRisks = RISK_ORDER.slice(0, 4).filter(
            (risk) => riskCount(scan, risk) > 0,
          );
          const isRunning = RUNNING_SCAN_STATUSES.has(scan.status);

          return (
            <Card
              key={scan.id}
              role="button"
              tabIndex={0}
              onClick={(event) => {
                if ((event.target as HTMLElement).closest("[data-no-row-click]")) return;
                onOpen(scan);
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onOpen(scan);
                }
              }}
              className="group/card h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
            >
              <CardHeader className="gap-4">
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={cn(
                      "flex size-11 shrink-0 items-center justify-center rounded-2xl shadow-sm",
                      isRunning
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    <ScanLine className="size-5" />
                  </span>
                  <div data-no-row-click>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Actions for ${scan.id}`}
                          disabled={cancellingId === scan.id}
                        >
                          {cancellingId === scan.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <MoreHorizontal className="size-4" />
                          )}
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => onOpen(scan)}>
                          <Eye className="size-4" />
                          View details
                        </DropdownMenuItem>
                        {isRunning && (
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            disabled={cancellingId === scan.id}
                            onClick={() => void onCancel(scan)}
                          >
                            <StopCircle className="size-4" />
                            Cancel scan
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <div className="min-w-0">
                  <CardTitle className="truncate text-base">{scan.target.name}</CardTitle>
                  <CardDescription className="mt-1 truncate font-mono text-xs">
                    {scan.id}
                  </CardDescription>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ScanStatusBadge status={scan.status} />
                  <Badge variant="outline" className="text-xs">
                    {scan.scanProfile.name}
                  </Badge>
                  <ScanModeBadge scan={scan} />
                  <ScanAuthBadge scan={scan} />
                </div>

                <div className="rounded-2xl border bg-muted/25 p-3">
                  <div className="flex items-center justify-between gap-3 text-sm">
                    <span className="text-muted-foreground">Progress</span>
                    <span className="font-medium tabular-nums">{scan.progress}%</span>
                  </div>
                  <Progress value={scan.progress} className="mt-2 h-1.5" />
                  <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">Scope</p>
                      <p className="truncate font-medium">{scan.scope.name}</p>
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">Findings</p>
                      <p className="font-medium tabular-nums">{scan.findingsCount}</p>
                    </div>
                  </div>
                  {nonZeroRisks.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {nonZeroRisks.map((risk) => (
                        <Badge
                          key={risk}
                          variant="outline"
                          className={cn("text-[10px] font-medium", RISK_BADGE_CLASS[risk])}
                        >
                          {risk[0]} {riskCount(scan, risk)}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                  <span className="truncate">
                    {scan.requestedBy?.displayName ?? "System"}
                  </span>
                  <span className="shrink-0">{formatDate(scan.queuedAt)}</span>
                </div>

                <div className="flex items-center gap-2" data-no-row-click>
                  <Button type="button" size="sm" className="flex-1" onClick={() => onOpen(scan)}>
                    <Eye className="size-4" />
                    Details
                  </Button>
                  {isRunning && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-1 text-destructive"
                      disabled={cancellingId === scan.id}
                      onClick={() => void onCancel(scan)}
                    >
                      <StopCircle className="size-4" />
                      Cancel
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card px-3 py-2">
        <div className="text-sm text-muted-foreground">{scans.length} scan(s)</div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <span>Rows:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setPage(0);
              }}
            >
              <SelectTrigger className="h-8 w-16">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[6, 9, 12, 24].map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <span className="text-sm text-muted-foreground">
            Page {safePage + 1} of {pageCount}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(0)}
              disabled={safePage === 0}
              aria-label="First cards page"
            >
              <ChevronsLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.max(0, safePage - 1))}
              disabled={safePage === 0}
              aria-label="Previous cards page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
              disabled={safePage >= pageCount - 1}
              aria-label="Next cards page"
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(pageCount - 1)}
              disabled={safePage >= pageCount - 1}
              aria-label="Last cards page"
            >
              <ChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>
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
