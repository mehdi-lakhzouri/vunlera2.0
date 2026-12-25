"use client"

import Link from "next/link"
import { Activity, AlertTriangle, Bell, FolderOpen } from "lucide-react"

import { EmptyRow, RowSkeletons } from "@/components/dashboard/parts"
import type { FindingStats } from "@/components/dashboard/finding-stats"
import { Panel } from "@/components/shared/panel"
import { LoadError } from "@/components/shared/load-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { describeStatus, ZapStatusBadge } from "@/components/zap/zap-meta"
import { useNotifications } from "@/lib/api/notifications"
import { useProjects } from "@/lib/api/projects"
import { useZapStatus, useZapSummary } from "@/lib/api/zap"
import type { FindingRisk } from "@/lib/scanning/types"
import { cn, formatRelativeTime } from "@/lib/utils"

/** The parts of the dashboard that the API already fills. */

export const useActiveProjects = () =>
  useProjects({
    status: "ACTIVE",
    limit: 5,
    sortBy: "updatedAt",
    sortOrder: "desc",
  })

const RISK_BADGES: Record<FindingRisk, string> = {
  CRITICAL:
    "border-red-300 bg-red-50 text-red-600 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-400",
  HIGH: "border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-500/35 dark:bg-orange-500/10 dark:text-orange-400",
  MEDIUM:
    "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-400",
  LOW: "border-blue-300 bg-blue-50 text-blue-600 dark:border-blue-500/35 dark:bg-blue-500/10 dark:text-blue-400",
  INFO: "bg-muted text-muted-foreground",
}

export function ActiveProjects({ findings }: { findings: FindingStats | null }) {
  const { data, error, refetch } = useActiveProjects()
  const projects = data?.data
  return (
    <Panel
      title="Active Projects"
      icon={FolderOpen}
      description="Recently updated workspaces"
      link={{ href: "/projects", label: "All" }}
    >
      {!projects ? (
        error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : (
          <RowSkeletons />
        )
      ) : projects.length === 0 ? (
        <EmptyRow icon={FolderOpen} text="No active project." compact />
      ) : (
        <ul className="space-y-3">
          {projects.map(({ id, name, updatedAt }) => {
            const risk = findings?.projectRisks[id]
            return (
              <li key={id} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/projects/${id}`}
                    className="block truncate text-sm font-medium hover:underline"
                  >
                    {name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    Updated {formatRelativeTime(updatedAt)}
                  </p>
                </div>
                {/* Without findings, nobody can say that a project is clear. */}
                {findings ? (
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-[10px]",
                      risk ? RISK_BADGES[risk] : "text-muted-foreground",
                    )}
                  >
                    {risk ?? "CLEAR"}
                  </Badge>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}



export function RecentActivity() {
  const { data, error, refetch } = useNotifications({ limit: 5 })
  const notifications = data?.data
  return (
    <Panel
      title="Recent Activity"
      description="Latest notifications from your workspace"
      link={{ href: "/notifications", label: "View all" }}
    >
      {!notifications ? (
        error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : (
          <RowSkeletons rows={5} />
        )
      ) : notifications.length === 0 ? (
        <EmptyRow icon={Bell} text="No recent notification." />
      ) : (
        <ul className="space-y-3">
          {notifications.map(({ id, title, message, readAt, createdAt }) => (
            <li key={id}>
              <Link
                href="/notifications"
                className={cn(
                  "flex items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/30",
                  !readAt && "border-primary/25 bg-primary/5",
                )}
              >
                <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                  <Bell aria-hidden className="size-4 text-muted-foreground" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{title}</span>
                    {readAt ? null : (
                      <span className="size-1.5 shrink-0 rounded-full bg-primary">
                        <span className="sr-only">Unread</span>
                      </span>
                    )}
                  </p>
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">
                    {message}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {formatRelativeTime(createdAt)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}

/** Above the page when the last check of ZAP failed. For administrators. */
export function ScannerAlert() {
  const { data } = useZapStatus()
  if (!data || ["CONNECTED", "DEGRADED", null].includes(data.status)) return null
  const { title, advice } = describeStatus(data.status)
  return (
    <Alert
      variant="destructive"
      className="enter-pop border-red-400/80 bg-red-50/30 dark:border-red-500/45 dark:bg-red-500/5"
    >
      <AlertTriangle />
      <AlertTitle>Scanner attention required</AlertTitle>
      <AlertDescription>
        <p>
          {title}. {advice}{" "}
          <Link href="/zap" className="font-medium underline">
            Open OWASP ZAP
          </Link>
        </p>
      </AlertDescription>
    </Alert>
  )
}

export function ScannerIntegration({ detailed }: { detailed: boolean }) {
  return (
    <Panel
      title="Scanner Integration"
      icon={Activity}
      description="OWASP ZAP operational readiness"
    >
      {detailed ? <ScannerStatus /> : <ScannerSummary />}
    </Panel>
  )
}

/** For administrators: what the last check found, and how fast ZAP answered. */
function ScannerStatus() {
  const { data, error, refetch } = useZapStatus()
  if (!data) {
    return error ? (
      <LoadError error={error} onRetry={() => void refetch()} />
    ) : (
      <Skeleton className="h-16 rounded-lg" />
    )
  }
  const { status, latencyMs, lastCheckedAt, version } = data
  const answers = status === "CONNECTED" || status === "DEGRADED"
  return (
    <ScannerRows
      answers={answers}
      detail={
        answers && latencyMs !== null
          ? `${latencyMs}ms latency`
          : describeStatus(status).title
      }
      badge={<ZapStatusBadge status={status} />}
      version={version}
      checked={lastCheckedAt ? formatRelativeTime(lastCheckedAt) : "Never"}
    />
  )
}

/** Everyone else learns whether it can be used, and nothing of its errors. */
function ScannerSummary() {
  const { data, error, refetch } = useZapSummary()
  if (!data) {
    return error ? (
      <LoadError error={error} onRetry={() => void refetch()} />
    ) : (
      <Skeleton className="h-16 rounded-lg" />
    )
  }
  return (
    <ScannerRows
      answers={data.available}
      detail={data.available ? "Ready to use" : "Not available"}
      version={data.version}
    />
  )
}

function ScannerRows({
  answers,
  detail,
  badge,
  version,
  checked,
}: {
  answers: boolean
  detail: string
  badge?: React.ReactNode
  version: string | null
  checked?: string
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden
            className={cn(
              "size-2.5 shrink-0 rounded-full",
              answers ? "bg-green-500" : "bg-red-500",
            )}
          />
          <div className="min-w-0">
            <p className="text-sm font-medium">ZAP API</p>
            <p className="text-xs text-muted-foreground">{detail}</p>
          </div>
        </div>
        {badge}
      </div>
      <dl className="space-y-2 text-xs">
        <div className="flex items-center justify-between">
          <dt className="text-muted-foreground">Version</dt>
          <dd>{version ?? "Unknown"}</dd>
        </div>
        {checked ? (
          <div className="flex items-center justify-between">
            <dt className="text-muted-foreground">Last check</dt>
            <dd>{checked}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  )
}
