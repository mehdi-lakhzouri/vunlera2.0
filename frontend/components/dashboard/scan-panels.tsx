"use client"

import Link from "next/link"
import { Gauge, ScanLine, ShieldCheck, Target } from "lucide-react"

import {
  EmptyRow,
  Outcome,
  RowSkeletons,
  StatPill,
} from "@/components/dashboard/parts"
import type { FindingStats } from "@/components/dashboard/finding-stats"
import { ResultsCell, RunCell, StatusCell } from "@/components/scans/list/scan-cells"
import { statusesOf } from "@/components/scans/list/scan-groups"
import { scanHref, TYPES } from "@/components/scans/scan-meta"
import { NOT_KNOWN } from "@/components/shared/kpi"
import { LoadError } from "@/components/shared/load-error"
import { Panel } from "@/components/shared/panel"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import { useScanCount, useScans } from "@/lib/api/scans"
import { formatRelativeTime } from "@/lib/utils"

/** The latest that ran, and how many ended in each way. */
export function useScanFigures() {
  const running = useScans({ status: statusesOf("running"), limit: 1 })
  const active = running.data?.meta.pagination?.total
  return {
    running: active,
    completed: useScanCount(statusesOf("completed"), active).data,
    failed: useScanCount(statusesOf("failed"), active).data,
    stopped: useScanCount(statusesOf("stopped"), active).data,
  }
}

type Figures = ReturnType<typeof useScanFigures>

export function ScanOutcomes({ completed, failed, stopped }: Figures) {
  const ended =
    completed === undefined || failed === undefined || stopped === undefined
      ? 0
      : completed + failed + stopped
  const rate = ended > 0 ? `${Math.round((100 * completed!) / ended)}%` : NOT_KNOWN
  return (
    <Panel
      title="Scan outcomes"
      description="How the scans of your projects ended"
      badge={`${rate} completed`}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Outcome label="Completed" value={completed} className="text-green-600" />
        <Outcome
          label="Failed or out of time"
          value={failed}
          className="text-red-600"
        />
        <Outcome label="Stopped" value={stopped} className="text-muted-foreground" />
      </div>
    </Panel>
  )
}

export function RecentScans() {
  const { data, error, refetch } = useScans({
    status: (["running", "completed", "failed", "stopped"] as const).flatMap(statusesOf),
    sortBy: "startedAt",
    sortOrder: "desc",
    limit: 5,
  })
  const scans = data?.data
  return (
    <Panel
      title="Recent Scans"
      description="The last ones that ran, in the projects you can open"
      link={{ href: "/scans", label: "View all" }}
    >
      {!scans ? (
        error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : (
          <RowSkeletons />
        )
      ) : scans.length === 0 ? (
        <EmptyRow icon={ScanLine} text="No scan has run yet." />
      ) : (
        <ul className="flex flex-col gap-3">
          {scans.map((scan) => (
            <li
              key={scan.id}
              className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border p-3"
            >
              <div className="min-w-0 flex-1 basis-56">
                <Link
                  href={scanHref(scan)}
                  className="block truncate text-sm font-medium hover:underline"
                >
                  {scan.name}
                </Link>
                <p className="truncate text-xs text-muted-foreground">
                  {scan.projectName} / {scan.targetName} · {TYPES[scan.type].label}
                </p>
              </div>
              <StatusCell scan={scan} />
              <div className="w-28">
                <ResultsCell scan={scan} />
              </div>
              <div className="w-28">
                <RunCell scan={scan} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/* What only the findings and the active scans will fill. */

interface Props {
  findings: FindingStats | null
}

export function PendingApprovals({ findings }: Props) {
  return (
    <Panel
      title="Pending Approvals"
      description="Protected active scans awaiting a decision"
      link={
        findings ? { href: "/active-scan-approvals", label: "Review all" } : undefined
      }
    >
      {findings?.pendingApprovals.length ? (
        <ul className="space-y-3">
          {findings.pendingApprovals.slice(0, 6).map((approval) => (
            <li key={approval.id}>
              <Link
                href="/active-scan-approvals"
                className="flex items-center gap-4 rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-3 transition-colors hover:bg-yellow-500/10"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium">
                      {approval.target}
                    </span>
                    <Badge
                      variant="outline"
                      className="border-amber-300 bg-amber-50 text-xs text-amber-600 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-400"
                    >
                      {approval.riskLevel}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {approval.policy} · {approval.candidates} candidates
                  </p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatRelativeTime(approval.requestedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyRow icon={ShieldCheck} text="No pending approval." />
      )}
    </Panel>
  )
}

export function TargetCoverage({ findings }: Props) {
  const coverage = findings?.coverage
  return (
    <Panel
      title="Target Coverage"
      icon={Gauge}
      description="Targets with a completed scan in the last 30 days"
    >
      <div className="space-y-4">
        <div className="flex items-end justify-between gap-3">
          <div>
            <p className="text-3xl font-semibold tabular-nums">
              {coverage ? `${coverage.percentage}%` : NOT_KNOWN}
            </p>
            <p className="text-xs text-muted-foreground">
              {coverage
                ? `${coverage.scannedTargets30d} of ${coverage.activeTargets} active targets`
                : "Vunlera does not measure it yet"}
            </p>
          </div>
          <Target aria-hidden className="size-8 text-muted-foreground/50" />
        </div>
        <Progress
          value={coverage?.percentage ?? 0}
          aria-label="Target coverage"
          className="h-2"
        />
        <div className="grid grid-cols-2 gap-2 text-xs">
          <StatPill label="All targets" value={coverage?.totalTargets} />
          <StatPill label="Healthy" value={coverage?.healthyTargets} />
        </div>
      </div>
    </Panel>
  )
}
