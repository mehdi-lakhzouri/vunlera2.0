"use client"

import dynamic from "next/dynamic"
import { Bug } from "lucide-react"

import { EmptyRow } from "@/components/dashboard/parts"
import { RISKS } from "@/components/scans/list/scan-cells"
import { ZapRiskBadge } from "@/components/shared/badges"
import { LoadError } from "@/components/shared/load-error"
import { Panel } from "@/components/shared/panel"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { useFindingStats, useFindingTrend } from "@/lib/api/findings"
import { FINDINGS_PAGE } from "@/lib/navigation"

const HEIGHT = "h-60"
const loading = () => <Skeleton className={HEIGHT} />

/** Loaded apart: the chart library is large. */
const RiskTrend = dynamic(
  () => import("@/components/dashboard/risk-trend").then((file) => file.RiskTrend),
  { ssr: false, loading },
)
const SeverityChart = dynamic(
  () =>
    import("@/components/findings/list/severity-chart").then(
      (file) => file.SeverityChart,
    ),
  { ssr: false, loading },
)

const MONTHS = 6

export function FindingTrend({ className }: { className?: string }) {
  const { months, error, refetch } = useFindingTrend(MONTHS)
  return (
    <Panel
      title="New Findings"
      description="Seen for the first time in each of the last six months, by ZAP severity"
      className={className}
    >
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : !months ? (
        loading()
      ) : months.every(({ total }) => total === 0) ? (
        <EmptyRow icon={Bug} text="No new finding in six months." />
      ) : (
        <RiskTrend months={months} />
      )}
    </Panel>
  )
}

export function FindingsBySeverity({ className }: { className?: string }) {
  const { data, error, refetch } = useFindingStats({})
  return (
    <Panel
      title="Findings by Severity"
      description="As ZAP rated them. Nobody has confirmed them yet"
      link={{ href: FINDINGS_PAGE.href, label: "View all" }}
      className={className}
    >
      {!data ? (
        error ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : (
          loading()
        )
      ) : data.total === 0 ? (
        <EmptyRow icon={Bug} text="No finding yet." />
      ) : (
        <SeverityChart counts={data.severities} className={HEIGHT} />
      )}
    </Panel>
  )
}

/** The highest severity that ZAP gave in a project. Nothing until it is known. */
export function ProjectRisk({ projectId }: { projectId: string }) {
  const { data } = useFindingStats({ projectId })
  if (!data) return null
  const worst = RISKS.find(([, key]) => data.severities[key] > 0)
  return worst ? (
    <ZapRiskBadge value={worst[0]} />
  ) : (
    // It does not mean that the project is safe.
    <Badge variant="outline">No finding</Badge>
  )
}
