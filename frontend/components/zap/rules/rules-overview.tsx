"use client"

import { InfoTip } from "@/components/shared/info-tip"
import { Breakdown, Fact, SyncFacts, SyncFailure } from "@/components/zap/catalog"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapRisk, ZapRuleStats } from "@/lib/api/models"
import { useZapRulesSync } from "@/lib/api/zap-rules"
import { humanize } from "@/lib/utils"

/** The tones of the badges, from the most serious. */
const RISKS: { risk: ZapRisk | null; color: string }[] = [
  { risk: "HIGH", color: "bg-red-500" },
  { risk: "MEDIUM", color: "bg-orange-500" },
  { risk: "LOW", color: "bg-yellow-500" },
  { risk: "INFORMATIONAL", color: "bg-sky-500" },
  { risk: null, color: "bg-muted-foreground/40" },
]

/** How serious the available rules are, and how fresh the catalog is. */
export function RulesOverview({
  stats,
  risk: selected,
  onRiskChange,
}: {
  /** Undefined while loading, or when it failed: the list then says why. */
  stats?: ZapRuleStats
  risk?: ZapRisk
  onRiskChange: (risk: ZapRisk | undefined) => void
}) {
  const { data: sync } = useZapRulesSync()
  const failure = <SyncFailure sync={sync} isEmpty={!stats?.total} />
  if (stats?.total === 0) return failure

  const ofType = (type: string) =>
    stats?.byType.find((entry) => entry.type === type)?.count ?? 0

  return (
    <>
      {failure}
      {stats ? (
        <Card>
          <CardContent className="grid gap-6 lg:grid-cols-[1fr_auto] lg:gap-10">
            <section aria-label="Rules by risk" className="min-w-0 space-y-3">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight tabular-nums">
                  {stats.available}
                </span>
                <span className="text-sm text-muted-foreground">
                  alerts from {stats.plugins} scan rules
                </span>
                <InfoTip label="About alerts and rules">
                  One scan rule can raise several alerts. Each has its own entry,
                  its own risk and its own fix.
                </InfoTip>
              </div>
              <Breakdown
                parts={RISKS.map(({ risk, color }) => ({
                  value: risk,
                  label: risk ? humanize(risk) : "Not rated",
                  count:
                    stats.byRisk.find((entry) => entry.risk === risk)?.count ?? 0,
                  color,
                }))}
                selected={selected}
                onSelect={onRiskChange}
              />
            </section>

            <dl className="grid grid-cols-2 content-start gap-x-8 gap-y-4 border-t pt-5 text-sm sm:grid-cols-4 lg:grid-cols-2 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
              <Fact label="Active">{ofType("ACTIVE")}</Fact>
              <Fact label="Passive">{ofType("PASSIVE")}</Fact>
              <SyncFacts sync={sync} />
            </dl>
          </CardContent>
        </Card>
      ) : (
        <Skeleton className="h-36 rounded-3xl" aria-busy="true" />
      )}
    </>
  )
}
