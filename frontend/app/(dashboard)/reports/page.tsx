"use client"

import * as React from "react"
import {
  Clock,
  Download,
  FileText,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import type { ColumnDef } from "@/components/data-table/data-table"
import { DataTable } from "@/components/data-table/data-table"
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Card, CardContent } from "@/components/ui/card"
import { Separator } from "@/components/ui/separator"
import { Progress } from "@/components/ui/progress"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { ReportStatusBadge } from "@/components/reports/report-status-badge"
import { reportsApi } from "@/lib/api/endpoints"
import { saveBlob } from "@/lib/download"
import { ApiError } from "@/lib/api/client"
import {
  TERMINAL_REPORT_STATUSES,
  type Report,
  type ReportFormat,
} from "@/lib/api/types"
import { useAuth } from "@/lib/auth/auth-context"

/** Matches the scan page's cadence; a report is comparably long-running. */
const POLL_INTERVAL_MS = 3000

export default function ReportsPage() {
  const { user } = useAuth()
  const [reports, setReports] = React.useState<Report[]>([])
  const [loading, setLoading] = React.useState(true)
  const [selected, setSelected] = React.useState<Report | null>(null)
  const [deleteTarget, setDeleteTarget] = React.useState<Report | null>(null)
  const [downloading, setDownloading] = React.useState<string | null>(null)

  // `silent` suppresses the spinner for polls AND for the mount load, which
  // starts with `loading` already true — setting it again synchronously inside
  // an effect is what triggers a cascading render.
  const load = React.useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const { data } = await reportsApi.list({ limit: 100 })
      setReports(data)
      // Keep the open sheet in step with the poll, so a user watching a report
      // render sees it become downloadable without closing and reopening.
      setSelected((current) =>
        current ? (data.find((r) => r.id === current.id) ?? current) : current,
      )
    } catch (error) {
      if (!silent) {
        toast.error(
          error instanceof ApiError ? error.message : "Could not load reports.",
        )
      }
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    // Fetch-on-mount, matching the other list pages. `silent` keeps it from
    // re-setting the spinner that already starts true.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(true)
  }, [load])

  // Poll only while something is actually in flight, and stop as soon as every
  // row is terminal — an idle reports page should make no requests at all.
  const hasPending = reports.some(
    (report) => !TERMINAL_REPORT_STATUSES.includes(report.status),
  )
  React.useEffect(() => {
    if (!hasPending) return
    const timer = window.setInterval(() => void load(true), POLL_INTERVAL_MS)
    return () => window.clearInterval(timer)
  }, [hasPending, load])

  async function download(report: Report, format: ReportFormat) {
    setDownloading(`${report.id}:${format}`)
    try {
      const { blob, filename } = await reportsApi.download(report.id, format)
      saveBlob(blob, filename ?? `${report.id}.${format.toLowerCase()}`)
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Download failed.",
      )
    } finally {
      setDownloading(null)
    }
  }

  async function remove(report: Report) {
    try {
      await reportsApi.remove(report.id)
      toast.success("Report deleted")
      setDeleteTarget(null)
      setSelected((current) => (current?.id === report.id ? null : current))
      await load(true)
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Could not delete report.",
      )
    }
  }

  const columns: ColumnDef<Report>[] = [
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
      cell: ({ row }) => (
        <span className="text-sm truncate max-w-[160px] block">
          {row.original.project.name}
        </span>
      ),
    },
    {
      accessorKey: "coverage",
      header: "Findings",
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
            <Progress value={row.original.progress} className="h-1.5 w-16" />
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
          <div data-no-row-click>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {report.artifacts.map((artifact) => (
                  <DropdownMenuItem
                    key={artifact.id}
                    onClick={() => void download(report, artifact.format)}
                  >
                    <Download className="size-4" />
                    Download {artifact.format}
                  </DropdownMenuItem>
                ))}
                {report.artifacts.length > 0 && <DropdownMenuSeparator />}
                <DropdownMenuItem onClick={() => setSelected(report)}>
                  <FileText className="size-4" />
                  Details
                </DropdownMenuItem>
                {canDelete && (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive"
                      onClick={() => setDeleteTarget(report)}
                    >
                      <Trash2 className="size-4" />
                      Delete
                    </DropdownMenuItem>
                  </>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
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
          onClick={() => void load()}
          disabled={loading}
        >
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <RefreshCw className="size-4" />
          )}
          Refresh
        </Button>
      </div>

      {hasPending && (
        <Alert className="border-blue-500/30 bg-blue-500/5">
          <RefreshCw className="size-4 text-blue-600 animate-spin" />
          <AlertTitle>Report in progress</AlertTitle>
          <AlertDescription>
            Generating explanations runs on a local model, one report at a time,
            so a large report can take several minutes.
          </AlertDescription>
        </Alert>
      )}

      <DataTable
        columns={columns}
        data={reports}
        searchKey="title"
        searchPlaceholder="Search reports..."
        emptyType="reports"
        onRowClick={(report) => setSelected(report)}
      />

      <Sheet
        open={!!selected}
        onOpenChange={(open) => !open && setSelected(null)}
      >
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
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
                      <Button
                        key={artifact.id}
                        className="flex-1"
                        variant={
                          artifact.format === "PDF" ? "default" : "outline"
                        }
                        disabled={
                          downloading === `${selected.id}:${artifact.format}`
                        }
                        onClick={() => void download(selected, artifact.format)}
                      >
                        {downloading === `${selected.id}:${artifact.format}` ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <Download className="size-4" />
                        )}
                        {artifact.format}
                        <span className="text-xs opacity-70">
                          {formatBytes(artifact.byteSize)}
                        </span>
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this report?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes &ldquo;{deleteTarget?.title}&rdquo; and
              its downloaded files. Copies already downloaded are unaffected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white"
              onClick={() => deleteTarget && void remove(deleteTarget)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
