"use client"

import Link from "next/link"
import { Gauge, ScanLine, Target } from "lucide-react"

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
import { Progress } from "@/components/ui/progress"
import { useScanCount, useScans } from "@/lib/api/scans"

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

/* What only the findings will fill. */

interface Props {
  findings: FindingStats | null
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
