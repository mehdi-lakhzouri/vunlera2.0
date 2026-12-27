"use client"

import dynamic from "next/dynamic"
import { Bug, ShieldX } from "lucide-react"

import { TRACKING_VALUES, TRACKINGS } from "@/components/findings/finding-meta"
import type { FindingList } from "@/components/findings/list/finding-filters"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { Panel } from "@/components/shared/panel"
import { Skeleton } from "@/components/ui/skeleton"
import type { FindingStats } from "@/lib/api/models"

const CHART_HEIGHT = "h-44"

/** Loaded apart: the chart library is large. */
const SeverityChart = dynamic(
  () =>
    import("@/components/findings/list/severity-chart").then(
      (file) => file.SeverityChart,
    ),
  { ssr: false, loading: () => <Skeleton className={CHART_HEIGHT} /> },
)

/** What the other filters leave. Most figures narrow the list to what they count. */
export function FindingsFigures({
  stats,
  loading,
  list: { filters, setFilter },
}: {
  /** Undefined while loading, or when it failed: the list then says why. */
  stats: FindingStats | undefined
  loading: boolean
  list: FindingList
}) {
  const counts = { NEW: stats?.new, RECURRING: stats?.recurring }
  const highOnly = filters.severity === "HIGH"
  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <KpiRow className="md:grid-cols-4 xl:grid-cols-2">
        <Kpi
          title="Findings"
          icon={Bug}
          value={stats?.total}
          loading={loading}
          description="Different things to check"
        />
        <Kpi
          title="High severity"
          icon={ShieldX}
          tone="critical"
          value={stats?.severities.high}
          loading={loading}
          description="Rated by ZAP, not checked"
          pressed={highOnly}
          onPress={() => setFilter("severity", highOnly ? undefined : "HIGH")}
        />
        {TRACKING_VALUES.map((tracking) => {
          const { label, icon, hint } = TRACKINGS[tracking]
          const pressed = filters.tracking === tracking
          return (
            <Kpi
              key={tracking}
              title={label}
              icon={icon}
              value={counts[tracking]}
              loading={loading}
              description={hint}
              pressed={pressed}
              onPress={() => setFilter("tracking", pressed ? undefined : tracking)}
            />
          )
        })}
      </KpiRow>
      <Panel title="By severity" description="The highest that ZAP gave to each finding.">
        {stats ? (
          <SeverityChart counts={stats.severities} className={CHART_HEIGHT} />
        ) : loading ? (
          <Skeleton className={CHART_HEIGHT} />
        ) : (
          <p className="text-sm text-muted-foreground">Not known.</p>
        )}
      </Panel>
    </div>
  )
}
