"use client"

import { AlertTriangle } from "lucide-react"

import { InfoTip } from "@/components/shared/info-tip"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Toggle } from "@/components/ui/toggle"
import type { ZapRisk, ZapRuleStats } from "@/lib/api/models"
import { useZapRulesSync } from "@/lib/api/zap-rules"
import { cn, formatDateTime, formatRelativeTime, humanize } from "@/lib/utils"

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

  const failure =
    sync?.status === "FAILED" ? (
      <Alert className="border-orange-500/40">
        <AlertTriangle />
        <AlertTitle>The last synchronization failed</AlertTitle>
        <AlertDescription>
          {sync.message ? `${sync.message} ` : null}
          {stats?.total ? "The catalog is as it was before." : null}
        </AlertDescription>
      </Alert>
    ) : null

  if (stats?.total === 0) return failure

  const count = (risk: ZapRisk | null) =>
    stats?.byRisk.find((entry) => entry.risk === risk)?.count ?? 0
  const present = RISKS.filter(({ risk }) => count(risk) > 0)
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
              <div
                aria-hidden="true"
                className="flex h-2.5 gap-0.5 overflow-hidden rounded-full"
              >
                {present.map(({ risk, color }) => (
                  <span
                    key={risk}
                    style={{ flexGrow: count(risk) }}
                    className={cn(
                      "min-w-1 basis-0 transition-opacity",
                      color,
                      selected && selected !== risk && "opacity-25"
                    )}
                  />
                ))}
              </div>
              <div className="-ml-2.5 flex flex-wrap items-center gap-1">
                {present.map(({ risk, color }) => {
                  const content = (
                    <>
                      <span
                        aria-hidden="true"
                        className={cn("size-2 rounded-full", color)}
                      />
                      {risk ? humanize(risk) : "Not rated"}
                      <span className="text-muted-foreground tabular-nums">
                        {count(risk)}
                      </span>
                    </>
                  )
                  return risk ? (
                    <Toggle
                      key={risk}
                      size="sm"
                      className="gap-1.5"
                      pressed={selected === risk}
                      onPressedChange={(on) => onRiskChange(on ? risk : undefined)}
                    >
                      {content}
                    </Toggle>
                  ) : (
                    <span
                      key="none"
                      className="inline-flex h-7 items-center gap-1.5 px-2.5 text-sm font-medium"
                    >
                      {content}
                    </span>
                  )
                })}
              </div>
            </section>

            <dl className="grid grid-cols-2 content-start gap-x-8 gap-y-4 border-t pt-5 text-sm sm:grid-cols-4 lg:grid-cols-2 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
              <Fact label="Active">{ofType("ACTIVE")}</Fact>
              <Fact label="Passive">{ofType("PASSIVE")}</Fact>
              <Fact label="ZAP version">{sync?.zapVersion}</Fact>
              <Fact label="Synchronized">
                {sync?.lastSuccessAt ? (
                  <time
                    dateTime={sync.lastSuccessAt}
                    title={formatDateTime(sync.lastSuccessAt)}
                  >
                    {formatRelativeTime(sync.lastSuccessAt)}
                  </time>
                ) : null}
              </Fact>
            </dl>
          </CardContent>
        </Card>
      ) : (
        <Skeleton className="h-36 rounded-3xl" aria-busy="true" />
      )}
    </>
  )
}

const Fact = ({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 font-medium tabular-nums">{children ?? "—"}</dd>
  </div>
)
