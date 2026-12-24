"use client"

import { BookOpenCheck, Bug, Eye, Puzzle, ShieldAlert, Unplug } from "lucide-react"

import { InfoTip } from "@/components/shared/info-tip"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { Breakdown } from "@/components/zap/catalog"
import { RISK_LEVELS } from "@/components/zap/zap-meta"
import { Card, CardContent } from "@/components/ui/card"
import type { ZapRisk, ZapRuleStats, ZapRuleType } from "@/lib/api/models"

export type RuleFilters = {
  type: ZapRuleType | undefined
  risk: ZapRisk | undefined
  addOn: string | undefined
  /** Digits, as typed. */
  cwe: string | undefined
  availability: "AVAILABLE" | "UNAVAILABLE" | undefined
}

/** What the catalog holds. Most figures narrow the list to what they count. */
export function RulesOverview({
  stats,
  loading,
  filters,
  onFilter,
}: {
  /** Undefined while loading, or when it failed: the list then says why. */
  stats?: ZapRuleStats
  loading: boolean
  filters: RuleFilters
  onFilter: <Name extends keyof RuleFilters>(
    name: Name,
    value: RuleFilters[Name],
  ) => void
}) {
  const ofType = (type: ZapRuleType) =>
    stats && (stats.byType.find((entry) => entry.type === type)?.count ?? 0)
  const ofRisk = (risk: ZapRisk | null) =>
    stats?.byRisk.find((entry) => entry.risk === risk)?.count ?? 0

  /** Pressed again, a figure shows everything. */
  const toggle = <Name extends keyof RuleFilters>(
    name: Name,
    value: NonNullable<RuleFilters[Name]>,
  ) => ({
    pressed: filters[name] === value,
    onPress: () => onFilter(name, filters[name] === value ? undefined : value),
  })

  return (
    <>
      <KpiRow>
        <Kpi
          title="Alerts"
          value={stats?.available}
          loading={loading}
          description={
            stats ? `From ${stats.plugins} scan rules` : "That ZAP can raise"
          }
          icon={BookOpenCheck}
        />
        <Kpi
          title="High risk"
          value={stats && ofRisk("HIGH")}
          loading={loading}
          description="The most serious"
          icon={ShieldAlert}
          {...toggle("risk", "HIGH")}
        />
        <Kpi
          title="Active"
          value={ofType("ACTIVE")}
          loading={loading}
          description="Found by attacking"
          icon={Bug}
          {...toggle("type", "ACTIVE")}
        />
        <Kpi
          title="Passive"
          value={ofType("PASSIVE")}
          loading={loading}
          description="Found by reading"
          icon={Eye}
          {...toggle("type", "PASSIVE")}
        />
        <Kpi
          title="Add-ons"
          value={stats?.byAddOn.filter(({ addOnId }) => addOnId).length}
          loading={loading}
          description="Bring these rules"
          icon={Puzzle}
        />
        <Kpi
          title="Gone from ZAP"
          value={stats?.unavailable}
          loading={loading}
          description="No longer installed"
          icon={Unplug}
          tone="warning"
          {...toggle("availability", "UNAVAILABLE")}
        />
      </KpiRow>

      {stats ? (
        <Card size="sm">
          <CardContent>
            <section aria-label="Alerts by risk" className="space-y-2.5">
              <p className="flex items-center gap-1.5 text-sm font-medium">
                How serious they are
                <InfoTip label="About risks">
                  The risk that ZAP gives to an alert before any test. How serious it
                  is for you depends on the application.
                </InfoTip>
              </p>
              <Breakdown
                parts={RISK_LEVELS.map(({ risk, label, color }) => ({
                  value: risk,
                  label,
                  count: ofRisk(risk),
                  color,
                }))}
                selected={filters.risk}
                onSelect={(risk) => onFilter("risk", risk)}
              />
            </section>
          </CardContent>
        </Card>
      ) : null}
    </>
  )
}
