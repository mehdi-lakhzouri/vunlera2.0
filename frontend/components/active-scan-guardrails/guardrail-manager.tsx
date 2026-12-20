"use client";

import * as React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Column } from "@/components/data-table/data-table";
import { LocalDataTable } from "@/components/data-table/local-data-table";
import { SCANNING_EMPTY_STATES } from "@/components/scanning/empty-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { activeScanGuardrailsApi } from "@/lib/sample-data";
import type {
  ActiveScanGuardrail,
  TargetEnvironment,
} from "@/lib/scanning/types";
import { cn } from "@/lib/utils";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  Gauge,
  LayoutGrid,
  RefreshCw,
  Search,
  ShieldAlert,
  Table2,
  Timer,
} from "lucide-react";
import { GuardrailDetailSheet } from "./guardrail-detail-sheet";
import { GuardrailIntroDialog } from "./guardrail-intro-dialog";
import {
  ENVIRONMENT_CLASS,
  formatGuardrailDate,
  STATUS_CLASS,
} from "./guardrail-meta";

type GuardrailViewMode = "cards" | "table";
type StatusFilter = "ALL" | "ACTIVE" | "ARCHIVED";
type EnvironmentFilter = "ALL" | TargetEnvironment;

const ENVIRONMENTS: TargetEnvironment[] = [
  "LOCAL",
  "LAB",
  "DEV",
  "STAGING",
  "PREPROD",
  "PROD",
];

const NO_GUARDRAILS: ActiveScanGuardrail[] = [];

export function GuardrailManager() {
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [status, setStatus] = React.useState<StatusFilter>("ACTIVE");
  const [environment, setEnvironment] =
    React.useState<EnvironmentFilter>("ALL");
  const [viewMode, setViewMode] = React.useState<GuardrailViewMode>("cards");

  const filters = {
    status: status === "ALL" ? undefined : status,
    environment: environment === "ALL" ? undefined : environment,
  };
  const { data, isPending, isFetching, refetch } = useQuery({
    queryKey: ["scanning", "guardrails", filters],
    queryFn: () => activeScanGuardrailsApi.list(filters),
    placeholderData: keepPreviousData,
  });
  const guardrails = data?.data ?? NO_GUARDRAILS;

  const detail = useQuery({
    queryKey: ["scanning", "guardrail", selectedId],
    queryFn: () => activeScanGuardrailsApi.detail(selectedId!),
    enabled: selectedId !== null,
  });

  const filtered = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return guardrails;
    return guardrails.filter((guardrail) =>
      [guardrail.name, guardrail.code, guardrail.description ?? ""].some(
        (value) => value.toLowerCase().includes(query),
      ),
    );
  }, [guardrails, search]);

  const stats = React.useMemo(
    () => ({
      active: guardrails.filter((g) => g.status === "ACTIVE").length,
      approvalRequired: guardrails.filter(
        (g) => g.latestVersion?.requiresApproval,
      ).length,
      prodPermitted: guardrails.filter((g) =>
        g.latestVersion?.permittedEnvironments.includes("PROD"),
      ).length,
    }),
    [guardrails],
  );

  const columns: Column<ActiveScanGuardrail>[] = [
    {
      accessorKey: "name",
      header: "Guardrail",
      cell: ({ row }) => {
        const guardrail = row.original;
        return (
          <div className="flex min-w-64 items-center gap-3">
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-2xl shadow-sm",
                guardrail.status === "ARCHIVED"
                  ? "bg-muted text-muted-foreground"
                  : "bg-primary/10 text-primary",
              )}
            >
              <ShieldAlert className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{guardrail.name}</p>
              <p className="max-w-sm truncate font-mono text-xs text-muted-foreground">
                {guardrail.code}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={cn("text-xs capitalize", STATUS_CLASS[row.original.status])}
        >
          {row.original.status.toLowerCase()}
        </Badge>
      ),
    },
    {
      id: "environments",
      header: "Environments",
      enableSorting: false,
      cell: ({ row }) => {
        const envs = row.original.latestVersion?.permittedEnvironments ?? [];
        if (envs.length === 0) {
          return <span className="text-sm text-muted-foreground">—</span>;
        }
        return (
          <div className="flex max-w-52 flex-wrap gap-1">
            {envs.map((env) => (
              <Badge
                key={env}
                variant="outline"
                className={cn("text-[11px]", ENVIRONMENT_CLASS[env])}
              >
                {env}
              </Badge>
            ))}
          </div>
        );
      },
    },
    {
      id: "approval",
      header: "Approval",
      enableSorting: false,
      cell: ({ row }) => {
        const required = row.original.latestVersion?.requiresApproval;
        return (
          <Badge
            variant="outline"
            className={cn(
              "text-xs",
              required
                ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                : "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400",
            )}
          >
            {required ? "Required" : "Auto"}
          </Badge>
        );
      },
    },
    {
      id: "limits",
      header: "Key limits",
      enableSorting: false,
      cell: ({ row }) => {
        const version = row.original.latestVersion;
        if (!version) {
          return <span className="text-sm text-muted-foreground">No version</span>;
        }
        return (
          <div className="space-y-1 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5">
              <Gauge className="size-3.5 shrink-0" />
              {version.maxAttackStrength} · cap {version.candidateCap}
            </p>
            <p className="flex items-center gap-1.5">
              <Timer className="size-3.5 shrink-0" />
              ≤ {version.maxScanDurationMinutes} min ·{" "}
              {version.maxRequestsPerSecond} req/s
            </p>
          </div>
        );
      },
    },
    {
      accessorKey: "updatedAt",
      header: "Updated",
      cell: ({ row }) => (
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {formatGuardrailDate(row.original.updatedAt)}
        </span>
      ),
    },
    {
      id: "actions",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`View ${row.original.name}`}
              onClick={() => setSelectedId(row.original.id)}
            >
              <Eye className="size-4" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>View details</TooltipContent>
        </Tooltip>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <GuardrailIntroDialog />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Active Scan Guardrails
          </h1>
          <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">
            Backend-enforced safety envelopes that bound every Active Scan launch:
            permitted environments, attack intensity, duration and rate limits,
            and the attack surface. Guardrails are immutable and cannot be edited
            from this page.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
          Refresh
        </Button>
      </div>

      <Card className="bg-card/80 shadow-sm">
        <CardContent className="p-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-10 pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search guardrails by name, code, description..."
                aria-label="Search guardrails"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={status}
                onValueChange={(value) => setStatus(value as StatusFilter)}
              >
                <SelectTrigger className="h-10 w-[142px]" aria-label="Status filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All statuses</SelectItem>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="ARCHIVED">Archived</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={environment}
                onValueChange={(value) =>
                  setEnvironment(value as EnvironmentFilter)
                }
              >
                <SelectTrigger className="h-10 w-[150px]" aria-label="Environment filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All environments</SelectItem>
                  {ENVIRONMENTS.map((env) => (
                    <SelectItem key={env} value={env}>
                      {env}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <ToggleGroup
                type="single"
                value={viewMode}
                onValueChange={(value) => {
                  if (value) setViewMode(value as GuardrailViewMode);
                }}
                variant="outline"
                size="sm"
                spacing={0}
                aria-label="Guardrail view"
                className="rounded-2xl"
              >
                <ToggleGroupItem
                  value="cards"
                  aria-label="Cards view"
                  className="h-10 gap-1.5"
                >
                  <LayoutGrid className="size-4" />
                  <span className="hidden sm:inline">Cards</span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="table"
                  aria-label="Table view"
                  className="h-10 gap-1.5"
                >
                  <Table2 className="size-4" />
                  <span className="hidden sm:inline">Table</span>
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {isPending
                  ? "Loading guardrails..."
                  : `${filtered.length} of ${guardrails.length} guardrail(s)`}
              </span>
              {!isPending && (
                <>
                  <Badge variant="outline">{stats.active} active</Badge>
                  <Badge
                    variant="outline"
                    className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  >
                    {stats.approvalRequired} require approval
                  </Badge>
                  {stats.prodPermitted > 0 && (
                    <Badge
                      variant="outline"
                      className="border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                    >
                      {stats.prodPermitted} allow PROD
                    </Badge>
                  )}
                </>
              )}
            </div>
            <span className="hidden sm:inline">
              {viewMode === "cards"
                ? "Cards highlight the enforced safety envelope."
                : "Table view keeps sorting and column controls."}
            </span>
          </div>
        </CardContent>
      </Card>

      {viewMode === "cards" ? (
        <GuardrailCardsView
          guardrails={filtered}
          loading={isPending}
          onOpenDetail={setSelectedId}
        />
      ) : (
        <LocalDataTable
          label="Active scan guardrails"
          columns={columns}
          data={filtered}
          getRowId={(guardrail) => guardrail.id}
          loading={isPending}
          empty={SCANNING_EMPTY_STATES.guardrails}
          onRowClick={(guardrail) => setSelectedId(guardrail.id)}
        />
      )}

      <GuardrailDetailSheet
        open={selectedId != null}
        detail={detail.data?.data ?? null}
        loading={detail.isFetching}
        onOpenChange={(open) => {
          if (!open) setSelectedId(null);
        }}
        onRefresh={() => void detail.refetch()}
      />
    </div>
  );
}

function GuardrailCardsView({
  guardrails,
  loading,
  onOpenDetail,
}: {
  guardrails: ActiveScanGuardrail[];
  loading: boolean;
  onOpenDetail: (id: string) => void;
}) {
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(9);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Card key={index}>
            <CardHeader className="gap-4">
              <div className="flex items-center justify-between">
                <Skeleton className="size-11 rounded-2xl" />
                <Skeleton className="h-7 w-20 rounded-xl" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-4 w-full" />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-16 w-full rounded-2xl" />
              <Skeleton className="h-9 w-full rounded-xl" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (guardrails.length === 0) return <EmptyState {...SCANNING_EMPTY_STATES.guardrails} />;

  const pageCount = Math.max(1, Math.ceil(guardrails.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const paged = guardrails.slice(safePage * pageSize, (safePage + 1) * pageSize);

  return (
    <div className="space-y-4">
      <div className="stagger-pop grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {paged.map((guardrail) => (
          <GuardrailCard
            key={guardrail.id}
            guardrail={guardrail}
            onOpenDetail={onOpenDetail}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card px-3 py-2">
        <div className="text-sm text-muted-foreground">
          {guardrails.length} card(s)
        </div>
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
              <SelectTrigger aria-label="Cards per page" className="h-8 w-16">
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
              aria-label="First page"
            >
              <ChevronsLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.max(0, safePage - 1))}
              disabled={safePage === 0}
              aria-label="Previous page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
              disabled={safePage >= pageCount - 1}
              aria-label="Next page"
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(pageCount - 1)}
              disabled={safePage >= pageCount - 1}
              aria-label="Last page"
            >
              <ChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function GuardrailCard({
  guardrail,
  onOpenDetail,
}: {
  guardrail: ActiveScanGuardrail;
  onOpenDetail: (id: string) => void;
}) {
  const version = guardrail.latestVersion;
  const archived = guardrail.status === "ARCHIVED";

  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("[data-no-row-click]")) return;
        onOpenDetail(guardrail.id);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpenDetail(guardrail.id);
        }
      }}
      className="group/card h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
    >
      <CardHeader className="gap-4">
        <div className="flex items-start justify-between gap-3">
          <span
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-2xl border shadow-sm",
              archived
                ? "bg-muted text-muted-foreground"
                : "bg-primary/10 text-primary",
            )}
          >
            <ShieldAlert className="size-5" />
          </span>
          <Badge
            variant="outline"
            className={cn("text-xs capitalize", STATUS_CLASS[guardrail.status])}
          >
            {guardrail.status.toLowerCase()}
          </Badge>
        </div>
        <div className="min-w-0">
          <p className="truncate text-base font-semibold leading-snug">
            {guardrail.name}
          </p>
          <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
            {guardrail.description ?? guardrail.code}
          </p>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-1.5">
          {version?.requiresApproval && (
            <Badge
              variant="outline"
              className="border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-400"
            >
              Approval required
            </Badge>
          )}
          {version && (
            <Badge variant="outline" className="text-[11px]">
              rev {version.revision}
            </Badge>
          )}
          {(version?.permittedEnvironments ?? []).slice(0, 3).map((env) => (
            <Badge
              key={env}
              variant="outline"
              className={cn("text-[11px]", ENVIRONMENT_CLASS[env])}
            >
              {env}
            </Badge>
          ))}
          {version && version.permittedEnvironments.length > 3 && (
            <Badge variant="outline" className="text-[11px]">
              +{version.permittedEnvironments.length - 3}
            </Badge>
          )}
        </div>

        {version ? (
          <div className="grid grid-cols-2 gap-2 rounded-2xl border bg-muted/25 p-3 text-xs">
            <Metric
              icon={<Gauge className="size-3.5" />}
              label="Attack"
              value={`${version.maxAttackStrength} max`}
            />
            <Metric
              icon={<ShieldAlert className="size-3.5" />}
              label="Candidate cap"
              value={String(version.candidateCap)}
            />
            <Metric
              icon={<Timer className="size-3.5" />}
              label="Scan limit"
              value={`${version.maxScanDurationMinutes} min`}
            />
            <Metric
              icon={<Timer className="size-3.5" />}
              label="Rate"
              value={`${version.maxRequestsPerSecond} req/s`}
            />
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed p-3 text-center text-xs text-muted-foreground">
            No versions defined.
          </p>
        )}

        <div data-no-row-click>
          <Button
            type="button"
            size="sm"
            className="w-full"
            onClick={() => onOpenDetail(guardrail.id)}
          >
            <Eye className="size-4" />
            View details
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function Metric({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className="mt-0.5 truncate font-medium tabular-nums text-foreground">
        {value}
      </p>
    </div>
  );
}
