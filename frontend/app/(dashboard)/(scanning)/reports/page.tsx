"use client"

import * as React from "react"
import { useQuery } from "@tanstack/react-query"
import {
  Clock,
  Download,
  FileText,
  MoreHorizontal,
  RefreshCw,
  Trash2,
} from "lucide-react"
import type { Column } from "@/components/data-table/data-table"
import { LocalDataTable } from "@/components/data-table/local-data-table"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Progress } from "@/components/ui/progress"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ReportStatusBadge } from "@/components/reports/report-status-badge"
import { SCANNING_EMPTY_STATES } from "@/components/scanning/empty-states"
import {
  PendingAction,
  PendingMenuItem,
} from "@/components/scanning/pending-action"
import { reportsApi } from "@/lib/sample-data"
import { TERMINAL_REPORT_STATUSES, type Report } from "@/lib/scanning/types"
import { useSession } from "@/lib/auth/session"
import { cn } from "@/lib/utils"

const NO_REPORTS: Report[] = []

export default function ReportsPage() {
  const { user } = useSession()
  const [selected, setSelected] = React.useState<Report | null>(null)
  const { data, isPending, isFetching, refetch } = useQuery({
    queryKey: ["scanning", "reports"],
    queryFn: () => reportsApi.list(),
  })
  const reports = data?.data ?? NO_REPORTS

  const hasPending = reports.some(
    (report) => !TERMINAL_REPORT_STATUSES.includes(report.status),
  )
  const columns: Column<Report>[] = [
    {
      accessorKey: "title",
      header: "Report",
      cell: ({ row }) => (
        <div className="min-w-0">
          <p className="text-sm font-medium truncate max-w-[260px]">
            {row.original.title}
          </p>
          <p className="text-xs text-muted-foreground">
            {row.original.scope === "FINDING"
              ? "Single finding"
              : row.original.scope === "SCAN"
                ? "Scan"
                : "Project"}
            {row.original.requestedFormats.length > 0 &&
              ` · ${row.original.requestedFormats.join(", ")}`}
          </p>
        </div>
      ),
    },
    {
      accessorKey: "project",
      header: "Project",
      enableSorting: false,
      cell: ({ row }) => (
        <span className="text-sm truncate max-w-[160px] block">
          {row.original.project.name}
        </span>
      ),
    },
    {
      accessorKey: "coverage",
      header: "Findings",
      enableSorting: false,
      cell: ({ row }) => (
        <Badge variant="outline" className="text-xs">
          {row.original.coverage.findingsIncluded}
        </Badge>
      ),
    },
    {
      accessorKey: "requestedAt",
      header: "Requested",
      cell: ({ row }) => (
        <div className="flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="size-3" />
          {new Date(row.original.requestedAt).toLocaleString()}
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <div className="flex items-center gap-2">
          <ReportStatusBadge status={row.original.status} />
          {!TERMINAL_REPORT_STATUSES.includes(row.original.status) && (
            <Progress
              value={row.original.progress}
              aria-label="Report progress"
              className="h-1.5 w-16"
            />
          )}
        </div>
      ),
    },
    {
      id: "actions",
      cell: ({ row }) => {
        const report = row.original
        const canDelete =
          user?.role === "ADMIN" || report.status !== "QUEUED"
        return (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${report.title}`}
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setSelected(report)}>
                <FileText className="size-4" />
                Details
              </DropdownMenuItem>
              {report.artifacts.length > 0 && <DropdownMenuSeparator />}
              {report.artifacts.map((artifact) => (
                <PendingMenuItem key={artifact.id}>
                  <Download className="size-4" />
                  Download {artifact.format}
                </PendingMenuItem>
              ))}
              {canDelete && (
                <>
                  <DropdownMenuSeparator />
                  <PendingMenuItem variant="destructive">
                    <Trash2 className="size-4" />
                    Delete
                  </PendingMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )
      },
    },
  ]

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Downloadable evidence reports for findings, scans and projects
          </p>
        </div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void refetch()}
          disabled={isFetching}
        >
          <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
          Refresh
        </Button>
      </div>

      {hasPending && (
        <Alert className="border-blue-500/30 bg-blue-500/5">
          <RefreshCw className="size-4 text-blue-600" />
          <AlertTitle>Report in progress</AlertTitle>
          <AlertDescription>
            Generating explanations runs on a local model, one report at a time,
            so a large report can take several minutes.
          </AlertDescription>
        </Alert>
      )}

      <LocalDataTable
        label="Reports"
        columns={columns}
        data={reports}
        getRowId={(report) => report.id}
        loading={isPending}
        searchKey="title"
        searchLabel="Search reports"
        empty={SCANNING_EMPTY_STATES.reports}
        onRowClick={(report) => setSelected(report)}
      />

      <Sheet
        open={!!selected}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-2xl overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <SheetTitle className="pr-8">{selected.title}</SheetTitle>
                <SheetDescription>
                  {selected.project.name} ·{" "}
                  {new Date(selected.requestedAt).toLocaleString()}
                </SheetDescription>
              </SheetHeader>

              <div className="mt-4 space-y-5 px-4 pb-6">
                <div className="flex items-center gap-3">
                  <ReportStatusBadge status={selected.status} />
                  {!TERMINAL_REPORT_STATUSES.includes(selected.status) && (
                    <Progress
                      value={selected.progress}
                      aria-label="Report progress"
                      className="flex-1 h-2"
                    />
                  )}
                </div>

                {selected.status === "FAILED" && selected.statusMessage && (
                  <Alert variant="destructive">
                    <AlertTitle>This report could not be generated</AlertTitle>
                    <AlertDescription className="text-xs break-words">
                      {selected.statusMessage}
                    </AlertDescription>
                  </Alert>
                )}

                <div className="grid grid-cols-3 gap-2">
                  <Stat
                    label="Findings"
                    value={selected.coverage.findingsIncluded}
                  />
                  <Stat
                    label="Explanations"
                    value={
                      selected.coverage.explanationsReused +
                      selected.coverage.explanationsGenerated
                    }
                  />
                  <Stat
                    label="Unavailable"
                    value={selected.coverage.explanationsSkipped}
                  />
                </div>

                {/* Why explanations are missing, rather than leaving the user
                    to assume those findings had nothing to say. */}
                {Object.keys(selected.coverage.skipReasons).length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium">
                      Why some explanations are missing
                    </p>
                    {Object.entries(selected.coverage.skipReasons).map(
                      ([reason, count]) => (
                        <div
                          key={reason}
                          className="flex justify-between text-xs text-muted-foreground"
                        >
                          <span>{reason.replace(/_/g, " ").toLowerCase()}</span>
                          <span>{count}</span>
                        </div>
                      ),
                    )}
                  </div>
                )}

                <Separator />

                <div className="space-y-2 text-sm">
                  <Row label="Scope" value={selected.scope} />
                  {selected.finding && (
                    <Row label="Finding" value={selected.finding.title} />
                  )}
                  {selected.scanId && (
                    <Row label="Scan" value={selected.scanId} />
                  )}
                  <Row
                    label="HTTP evidence"
                    value={selected.options.includeHttpEvidence ? "Included" : "Excluded"}
                  />
                  <Row
                    label="Reasoning trace"
                    value={selected.options.includeReasoningTrace ? "Included" : "Excluded"}
                  />
                  {selected.finishedAt && (
                    <Row
                      label="Completed"
                      value={new Date(selected.finishedAt).toLocaleString()}
                    />
                  )}
                </div>

                {selected.artifacts.length > 0 && (
                  <div className="flex gap-2 pt-1">
                    {selected.artifacts.map((artifact) => (
                      <PendingAction
                        key={artifact.id}
                        className="flex-1"
                        variant={
                          artifact.format === "PDF" ? "default" : "outline"
                        }
                      >
                        <Download className="size-4" />
                        {artifact.format}
                        <span className="text-xs opacity-70">
                          {formatBytes(artifact.byteSize)}
                        </span>
                      </PendingAction>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="pt-3 pb-3 text-center">
        <div className="text-xl font-bold">{value}</div>
        <div className="text-xs text-muted-foreground">{label}</div>
      </CardContent>
    </Card>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="text-right truncate">{value}</span>
    </div>
  )
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
