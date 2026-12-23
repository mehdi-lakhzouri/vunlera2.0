"use client"

import { InfoTip } from "@/components/shared/info-tip"
import { Breakdown, Fact, SyncFacts, SyncFailure } from "@/components/zap/catalog"
import { LIMITS, SOURCES, STATUSES } from "@/components/zap/policies/policy-meta"
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapPolicyStats, ZapPolicyStatus } from "@/lib/api/models"
import { useZapPoliciesSync } from "@/lib/api/zap-policies"
import { humanize } from "@/lib/utils"

/** How many policies can be trusted, and what ZAP leaves unsaid about them. */
export function PoliciesOverview({
  stats,
  status: selected,
  onStatusChange,
}: {
  /** Undefined while loading, or when it failed: the list then says why. */
  stats?: ZapPolicyStats
  status?: ZapPolicyStatus
  onStatusChange: (status: ZapPolicyStatus | undefined) => void
}) {
  const { data: sync } = useZapPoliciesSync()
  const failure = <SyncFailure sync={sync} isEmpty={!stats?.total} />
  if (stats?.total === 0) return failure

  return (
    <>
      {failure}
      {stats ? (
        <Card>
          <CardContent className="grid gap-6 lg:grid-cols-[1fr_auto] lg:gap-10">
            <section aria-label="Policies by status" className="min-w-0 space-y-3">
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold tracking-tight tabular-nums">
                  {stats.total}
                </span>
                <span className="text-sm text-muted-foreground">
                  {stats.total === 1 ? "active scan policy" : "active scan policies"}
                </span>
                <InfoTip label="About policies">
                  A policy says which attacks an active scan tries, and how hard.
                  Vunlera reads them from ZAP and never changes them.
                </InfoTip>
              </div>
              <Breakdown
                parts={stats.byStatus.map(({ status, count }) => ({
                  value: status,
                  label: humanize(status),
                  count,
                  color: STATUSES[status].color,
                }))}
                selected={selected}
                onSelect={onStatusChange}
              />
            </section>

            <dl className="grid grid-cols-2 content-start gap-x-8 gap-y-4 border-t pt-5 text-sm sm:grid-cols-4 lg:grid-cols-2 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-10">
              {stats.bySource
                .filter(({ count }) => count > 0)
                .map(({ source, count }) => (
                  <Fact key={source} label={SOURCES[source].label}>
                    {count}
                  </Fact>
                ))}
              <SyncFacts sync={sync} />
            </dl>
          </CardContent>
          <CardContent>
            <Accordion type="single" collapsible>
              <AccordionItem value="limits">
                <AccordionTrigger>
                  What ZAP does not tell about its policies
                </AccordionTrigger>
                <AccordionContent>
                  <dl className="grid gap-4 md:grid-cols-3">
                    {Object.values(LIMITS).map(({ title, text }) => (
                      <div key={title}>
                        <dt className="font-medium">{title}</dt>
                        <dd className="mt-1 text-muted-foreground">{text}</dd>
                      </div>
                    ))}
                  </dl>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </CardContent>
        </Card>
      ) : (
        <Skeleton className="h-36 rounded-3xl" aria-busy="true" />
      )}
    </>
  )
}
