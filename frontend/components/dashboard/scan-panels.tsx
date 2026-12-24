import Link from "next/link"
import { Clock, Gauge, ScanLine, ShieldCheck, Target } from "lucide-react"

import {
  EmptyRow,
  Outcome,
  StatPill,
} from "@/components/dashboard/parts"
import type { ScanStats } from "@/components/dashboard/scan-stats"
import { NOT_KNOWN } from "@/components/shared/kpi"
import { Panel } from "@/components/shared/panel"
import { Badge } from "@/components/ui/badge"
import { Progress } from "@/components/ui/progress"
import {
  formatScanStatusLabel,
  SCAN_STATUS_BADGE_CLASS,
  TERMINAL_SCAN_STATUSES,
} from "@/lib/scans/status"
import { cn, formatDateTime, formatRelativeTime } from "@/lib/utils"

/** The parts of the dashboard that only scans can fill. */
interface Props {
  scans: ScanStats | null
}

export function ScanOutcomes({ scans }: Props) {
  const outcomes = scans?.outcomes
  return (
    <Panel
      title="30-day scan outcomes"
      description="Terminal execution reliability"
      badge={`${outcomes ? `${outcomes.successRate}%` : NOT_KNOWN} success rate`}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Outcome
          label="Completed"
          value={outcomes?.completed}
          className="text-green-600"
        />
        <Outcome
          label="Failed / timeout"
          value={outcomes?.failed}
          className="text-red-600"
        />
        <Outcome
          label="Cancelled"
          value={outcomes?.cancelled}
          className="text-muted-foreground"
        />
      </div>
    </Panel>
  )
}

export function RecentScans({ scans }: Props) {
  return (
    <Panel
      title="Recent Scans"
      description="Latest accessible executions"
      link={scans ? { href: "/scans", label: "View all" } : undefined}
    >
      {scans?.recentScans.length ? (
        <ul className="space-y-3">
          {scans.recentScans.map((scan) => (
            <li key={scan.id}>
              <Link
                href={`/scans/${scan.id}`}
                className="flex flex-col gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-medium">
                      {scan.project}
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px]",
                        SCAN_STATUS_BADGE_CLASS[scan.status],
                      )}
                    >
                      {formatScanStatusLabel(scan.status)}
                    </Badge>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">
                    {scan.target} · {scan.profile} · {scan.findings} findings
                  </p>
                </div>
                {TERMINAL_SCAN_STATUSES.has(scan.status) ? null : (
                  <div className="w-full sm:w-28">
                    <Progress
                      value={scan.progress}
                      aria-label="Progress"
                      className="h-1.5"
                    />
                    <p className="mt-1 text-center text-xs text-muted-foreground">
                      {scan.progress}%
                    </p>
                  </div>
                )}
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  <Clock aria-hidden className="size-3" />
                  {formatDateTime(scan.startedAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyRow icon={ScanLine} text="No scan has been launched yet." />
      )}
    </Panel>
  )
}

export function PendingApprovals({ scans }: Props) {
  return (
    <Panel
      title="Pending Approvals"
      description="Protected active scans awaiting a decision"
      link={
        scans ? { href: "/active-scan-approvals", label: "Review all" } : undefined
      }
    >
      {scans?.pendingApprovals.length ? (
        <ul className="space-y-3">
          {scans.pendingApprovals.slice(0, 6).map((approval) => (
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

export function TargetCoverage({ scans }: Props) {
  const coverage = scans?.coverage
  return (
    <Panel
      title="Target Coverage"
      icon={Gauge}
      description="Completed scans in the last 30 days"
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
                : "Known after the first scan"}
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
