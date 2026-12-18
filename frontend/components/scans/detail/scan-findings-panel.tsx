"use client";

import * as React from "react";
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  AlertCircle,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Eye,
  ExternalLink,
  LayoutGrid,
  Table2,
  Target,
} from "lucide-react";
import {
  FindingActions,
  FindingRiskBadge,
  FindingStatusBadge,
  type ReviewSubmit,
} from "@/components/findings/finding-detail-sheet";
import type {
  FindingConfidence,
  FindingRisk,
  ZapFinding,
  ZapFindingStatus,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { RISK_CLASS } from "./scan-risk-meta";

export type FindingViewMode = "table" | "cards";

const STATUS_OPTIONS: { value: ZapFindingStatus; label: string }[] = [
  { value: "NEEDS_REVIEW", label: "Needs review" },
  { value: "VALIDATED", label: "Validated" },
  { value: "FALSE_POSITIVE", label: "False positive" },
];

const CONFIDENCE_OPTIONS: FindingConfidence[] = ["HIGH", "MEDIUM", "LOW"];

export function ScanFindingsPanel({
  findings,
  riskSummary,
  totalCount,
  findingView,
  onFindingViewChange,
  riskFilter,
  onRiskFilterChange,
  busy,
  onReview,
  onOpen,
}: {
  findings: ZapFinding[];
  riskSummary: Record<FindingRisk, number>;
  /** Authoritative backend count; the loaded list is capped at 100 rows. */
  totalCount: number;
  findingView: FindingViewMode;
  onFindingViewChange: (view: FindingViewMode) => void;
  riskFilter: FindingRisk | null;
  onRiskFilterChange: (risk: FindingRisk | null) => void;
  busy: string | null;
  onReview: ReviewSubmit;
  onOpen: (finding: ZapFinding) => void;
}) {
  const [statusFilter, setStatusFilter] = React.useState<"all" | ZapFindingStatus>("all");
  const [confidenceFilter, setConfidenceFilter] =
    React.useState<"all" | FindingConfidence>("all");

  const filtered = React.useMemo(
    () =>
      findings.filter((finding) => {
        if (riskFilter && finding.risk !== riskFilter) return false;
        if (statusFilter !== "all" && finding.status !== statusFilter) {
          return false;
        }
        if (
          confidenceFilter !== "all" &&
          finding.confidence !== confidenceFilter
        ) {
          return false;
        }
        return true;
      }),
    [findings, riskFilter, statusFilter, confidenceFilter],
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-5" aria-label="Filter by severity">
        {(Object.keys(riskSummary) as FindingRisk[]).map((risk) => {
          const isActive = riskFilter === risk;
          return (
            <button
              key={risk}
              type="button"
              onClick={() => onRiskFilterChange(isActive ? null : risk)}
              aria-pressed={isActive}
              aria-label={`${risk}: ${riskSummary[risk]} findings — ${
                isActive ? "clear filter" : "filter list"
              }`}
              className="text-left focus-visible:outline-none"
            >
              <Card
                className={cn(
                  "border transition-all",
                  RISK_CLASS[risk],
                  isActive
                    ? "ring-2 ring-ring"
                    : "hover:-translate-y-0.5 hover:shadow-sm",
                )}
              >
                <CardContent className="p-3">
                  <p className="text-2xl font-semibold tabular-nums">
                    {riskSummary[risk]}
                  </p>
                  <p className="text-xs font-medium">
                    {risk}
                    {isActive ? " ✕" : ""}
                  </p>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {filtered.length} of {findings.length} loaded finding
          {findings.length === 1 ? "" : "s"}
          {totalCount > findings.length
            ? ` (${totalCount} total — first ${findings.length} loaded)`
            : ""}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={statusFilter}
            onValueChange={(value) =>
              setStatusFilter(value as "all" | ZapFindingStatus)
            }
          >
            <SelectTrigger className="h-8 w-[150px]" aria-label="Status filter">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              {STATUS_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={confidenceFilter}
            onValueChange={(value) =>
              setConfidenceFilter(value as "all" | FindingConfidence)
            }
          >
            <SelectTrigger
              className="h-8 w-[150px]"
              aria-label="Confidence filter"
            >
              <SelectValue placeholder="Confidence" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All confidence</SelectItem>
              {CONFIDENCE_OPTIONS.map((option) => (
                <SelectItem key={option} value={option} className="capitalize">
                  {option.toLowerCase()}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <ToggleGroup
            type="single"
            size="sm"
            value={findingView}
            onValueChange={(v) => v && onFindingViewChange(v as FindingViewMode)}
            className="rounded-lg border"
          >
            <ToggleGroupItem value="table" aria-label="Table view" className="gap-1.5">
              <Table2 className="size-4" />
              <span className="hidden sm:inline">Table</span>
            </ToggleGroupItem>
            <ToggleGroupItem value="cards" aria-label="Card view" className="gap-1.5">
              <LayoutGrid className="size-4" />
              <span className="hidden sm:inline">Cards</span>
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {findings.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No findings imported for this scan yet.
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
          No findings match the current filters.
        </div>
      ) : findingView === "table" ? (
        <FindingsTable
          findings={filtered}
          busy={busy}
          onReview={onReview}
          onOpen={onOpen}
        />
      ) : (
        <FindingCardsView
          findings={filtered}
          busy={busy}
          onReview={onReview}
          onOpen={onOpen}
        />
      )}
    </div>
  );
}

function FindingsTable({
  findings,
  busy,
  onReview,
  onOpen,
}: {
  findings: ZapFinding[];
  busy: string | null;
  onReview: ReviewSubmit;
  onOpen: (finding: ZapFinding) => void;
}) {
  const columns: ColumnDef<ZapFinding>[] = [
    {
      accessorKey: "risk",
      header: "Risk",
      cell: ({ row }) => <FindingRiskBadge risk={row.original.risk} />,
    },
    {
      accessorKey: "title",
      header: "Finding",
      cell: ({ row }) => (
        <div className="min-w-0 max-w-[360px]">
          <div className="truncate font-medium">{row.original.title}</div>
          <div className="mt-1 flex flex-wrap gap-1">
            <FindingExecutionBadges finding={row.original} />
          </div>
          <div className="truncate font-mono text-xs text-muted-foreground">
            {row.original.method ?? "GET"} {row.original.displayUrl}
          </div>
        </div>
      ),
    },
    {
      accessorKey: "confidence",
      header: "Confidence",
      cell: ({ row }) => (
        <span className="text-xs capitalize text-muted-foreground">
          {row.original.confidence.toLowerCase()}
        </span>
      ),
    },
    {
      accessorKey: "cweId",
      header: "CWE",
      cell: ({ row }) =>
        row.original.cweId ? (
          <a
            data-no-row-click
            href={`https://cwe.mitre.org/data/definitions/${row.original.cweId}.html`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium text-primary hover:underline"
          >
            CWE-{row.original.cweId}
            <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => <FindingStatusBadge status={row.original.status} />,
    },
    {
      id: "actions",
      header: "",
      cell: ({ row }) => (
        <div data-no-row-click>
          <FindingActions
            finding={row.original}
            busy={busy}
            onReview={onReview}
            variant="circular"
          />
        </div>
      ),
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={findings}
      searchKey="title"
      getRowId={(finding) => finding.id}
      onRowClick={onOpen}
    />
  );
}

function FindingCardsView({
  findings,
  busy,
  onReview,
  onOpen,
}: {
  findings: ZapFinding[];
  busy: string | null;
  onReview: ReviewSubmit;
  onOpen: (finding: ZapFinding) => void;
}) {
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(9);

  const pageCount = Math.max(1, Math.ceil(findings.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pagedFindings = findings.slice(
    safePage * pageSize,
    (safePage + 1) * pageSize,
  );

  return (
    <div className="space-y-4">
      <div className="stagger-pop grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {pagedFindings.map((finding) => (
          <FindingCard
            key={finding.id}
            finding={finding}
            busy={busy}
            onReview={onReview}
            onOpen={onOpen}
          />
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card px-3 py-2">
        <div className="text-sm text-muted-foreground">
          {findings.length} card(s)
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

function FindingCard({
  finding,
  busy,
  onReview,
  onOpen,
}: {
  finding: ZapFinding;
  busy: string | null;
  onReview: ReviewSubmit;
  onOpen: (finding: ZapFinding) => void;
}) {
  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={(event) => {
        if ((event.target as HTMLElement).closest("[data-no-row-click]")) {
          return;
        }
        onOpen(finding);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen(finding);
        }
      }}
      className="group/card h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
    >
      <CardHeader className="gap-4">
        <div className="flex items-start justify-between gap-3">
          <span
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-2xl border shadow-sm",
              RISK_CLASS[finding.risk],
            )}
          >
            <AlertCircle className="size-5" />
          </span>
          <div
            data-no-row-click
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <FindingActions
              finding={finding}
              busy={busy}
              onReview={onReview}
              variant="circular"
            />
          </div>
        </div>

        <div className="min-w-0">
          <CardTitle className="line-clamp-2 text-base leading-snug">
            {finding.title}
          </CardTitle>
          <CardDescription className="mt-1 truncate font-mono text-xs">
            {finding.method ?? "GET"} {finding.displayUrl}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <FindingRiskBadge risk={finding.risk} />
          <FindingStatusBadge status={finding.status} />
          <FindingExecutionBadges finding={finding} />
          <Badge variant="outline" className="text-xs capitalize">
            {finding.confidence.toLowerCase()} confidence
          </Badge>
        </div>

        <div className="rounded-2xl border bg-muted/25 p-3">
          <div className="grid gap-3 text-sm sm:grid-cols-2">
            <FindingCardField
              label="Target"
              value={finding.target.name}
              icon={<Target className="size-4" />}
            />
            <FindingCardField
              label="Last seen"
              value={new Date(finding.lastSeenAt).toLocaleDateString()}
              icon={<CalendarClock className="size-4" />}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {finding.parameter ? (
              <Badge variant="outline" className="font-mono text-[11px]">
                param: {finding.parameter}
              </Badge>
            ) : null}
            {finding.cweId ? (
              <a
                data-no-row-click
                href={`https://cwe.mitre.org/data/definitions/${finding.cweId}.html`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                onClick={(event) => event.stopPropagation()}
              >
                CWE-{finding.cweId}
                <ExternalLink className="size-3" />
              </a>
            ) : null}
            {finding.zapPluginId ? (
              <span className="font-mono">ZAP {finding.zapPluginId}</span>
            ) : null}
          </div>
        </div>

        <div className="flex items-center gap-2" data-no-row-click>
          <Button
            type="button"
            size="sm"
            className="flex-1"
            onClick={() => onOpen(finding)}
          >
            <Eye className="size-4" />
            Details
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function FindingExecutionBadges({ finding }: { finding: ZapFinding }) {
  return (
    <>
      <Badge variant="outline" className="text-[10px]">
        {finding.scanMode}
      </Badge>
      {finding.authContext?.authProven ? (
        <Badge
          variant="outline"
          className="border-green-500/30 bg-green-500/10 text-[10px] text-green-600"
        >
          AUTHENTICATED
        </Badge>
      ) : finding.authContext?.profileAttached ? (
        <Badge
          variant="outline"
          className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400"
        >
          AUTH UNPROVEN
        </Badge>
      ) : (
        <Badge
          variant="outline"
          className="bg-muted text-[10px] text-muted-foreground"
        >
          ANONYMOUS
        </Badge>
      )}
      {finding.protectedRoute === true ? (
        <Badge
          variant="outline"
          className="border-amber-500/30 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-400"
        >
          PROTECTED ROUTE
        </Badge>
      ) : null}
    </>
  );
}

function FindingCardField({
  label,
  value,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  icon: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </p>
      <div className="mt-1 truncate text-sm font-medium">{value}</div>
    </div>
  );
}
