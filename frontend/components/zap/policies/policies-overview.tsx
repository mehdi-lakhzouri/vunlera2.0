"use client"

import {
  CircleCheck,
  ListChecks,
  Puzzle,
  RefreshCw,
  TriangleAlert,
  Unplug,
} from "lucide-react"

import { Kpi, KpiRow } from "@/components/shared/kpi"
import type {
  ZapPolicySource,
  ZapPolicyStats,
  ZapPolicyStatus,
} from "@/lib/api/models"

export type PolicyFilters = {
  source: ZapPolicySource | undefined
  status: ZapPolicyStatus | undefined
}

/** How many policies can be trusted. Most figures narrow the list to what they count. */
export function PoliciesOverview({
  stats,
  loading,
  filters,
  onFilter,
}: {
  /** Undefined while loading, or when it failed: the list then says why. */
  stats?: ZapPolicyStats
  loading: boolean
  filters: PolicyFilters
  onFilter: <Name extends keyof PolicyFilters>(
    name: Name,
    value: PolicyFilters[Name],
  ) => void
}) {
  /** Pressed again, a figure shows everything. */
  const ofStatus = (status: ZapPolicyStatus) => ({
    value:
      stats &&
      (stats.byStatus.find((entry) => entry.status === status)?.count ?? 0),
    loading,
    pressed: filters.status === status,
    onPress: () =>
      onFilter("status", filters.status === status ? undefined : status),
  })
  const addOns = filters.source === "ADD_ON"

  return (
    <KpiRow>
      <Kpi
        title="Policies"
        value={stats?.total}
        loading={loading}
        description="Ways to attack"
        icon={ListChecks}
      />
      <Kpi
        title="Ready"
        description="All their rules can run"
        icon={CircleCheck}
        {...ofStatus("AVAILABLE")}
      />
      <Kpi
        title="Out of date"
        description="ZAP changed since"
        icon={RefreshCw}
        tone="warning"
        {...ofStatus("STALE")}
      />
      <Kpi
        title="Incomplete"
        description="Some rules cannot run"
        icon={TriangleAlert}
        tone="critical"
        {...ofStatus("INCOMPATIBLE")}
      />
      <Kpi
        title="Gone from ZAP"
        description="No longer there"
        icon={Unplug}
        tone="warning"
        {...ofStatus("UNAVAILABLE")}
      />
      <Kpi
        title="From add-ons"
        value={
          stats &&
          (stats.bySource.find(({ source }) => source === "ADD_ON")?.count ?? 0)
        }
        loading={loading}
        description="Made by the ZAP team"
        icon={Puzzle}
        pressed={addOns}
        onPress={() => onFilter("source", addOns ? undefined : "ADD_ON")}
      />
    </KpiRow>
  )
}
