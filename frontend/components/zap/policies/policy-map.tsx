"use client"

import * as React from "react"
import Link from "next/link"
import { ArrowUpRight, ChevronLeft, ChevronRight, ListChecks } from "lucide-react"

import { ListToolbar } from "@/components/data-table/list-toolbar"
import { TablePagination } from "@/components/data-table/table-pagination"
import type { ListState } from "@/components/data-table/use-list-state"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { ZapRiskBadge } from "@/components/shared/badges"
import {
  byRisk,
  CoverageLegend,
  ruleName,
  Square,
  type RiskGroup,
} from "@/components/zap/policies/coverage"
import { ruleHref } from "@/components/zap/rules/rule-details"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { ResponseMeta, ZapPolicyItem, ZapPolicyRule } from "@/lib/api/models"
import { useZapPolicyRuleSets } from "@/lib/api/zap-policies"
import { cn } from "@/lib/utils"

type RuleSet = Map<number, ZapPolicyRule>

/** The policies side by side, rule by rule: what one tries and the other leaves out. */
export function PolicyMap({
  query,
  list,
  toolbar,
  empty,
  onOpen,
}: {
  query: {
    data?: { data: ZapPolicyItem[]; meta: ResponseMeta }
    error: unknown
    isPlaceholderData: boolean
    refetch: () => unknown
  }
  list: ListState
  toolbar: Pick<React.ComponentProps<typeof ListToolbar>, "searchLabel" | "filters">
  empty: React.ComponentProps<typeof EmptyState>
  onOpen: (policy: ZapPolicyItem) => void
}) {
  const policies = query.data?.data
  return (
    <div className="flex flex-col gap-4">
      <ListToolbar list={list} {...toolbar} />
      {query.error && !policies ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : !policies ? (
        <Skeleton className="h-96 rounded-3xl" aria-busy="true" />
      ) : policies.length === 0 ? (
        list.isFiltered ? (
          <NoMatch onClear={list.reset} />
        ) : (
          <EmptyState {...empty} />
        )
      ) : (
        <Comparison policies={policies} onOpen={onOpen} />
      )}
      <TablePagination
        list={list}
        total={query.data?.meta.pagination?.total ?? 0}
      />
    </div>
  )
}

function Comparison({
  policies,
  onOpen,
}: {
  policies: ZapPolicyItem[]
  onOpen: (policy: ZapPolicyItem) => void
}) {
  const queries = useZapPolicyRuleSets(policies.map(({ id }) => id))
  const [selectedId, setSelectedId] = React.useState<number>()

  const failed = queries.find(({ error, data }) => error && !data)
  const known = queries.flatMap(({ data }) => data ?? [])
  if (known.length === 0) {
    return failed ? (
      <LoadError error={failed.error} onRetry={() => void failed.refetch()} />
    ) : queries.some(({ isPending }) => isPending) ? (
      <Skeleton
        className="h-96 rounded-3xl"
        aria-busy="true"
        aria-label="Loading the rules of the policies"
      />
    ) : (
      <EmptyState
        icon={ListChecks}
        title="No rules to compare"
        description="ZAP had no active scan rule when these policies were read."
      />
    )
  }

  // They may differ from one policy to the next, for instance after an update of ZAP.
  const levels = byRisk([
    ...new Map(known.map((rule) => [rule.pluginId, rule])).values(),
  ])
  const columns = levels.flatMap(({ rules }) => rules)
  const position = Math.max(
    0,
    columns.findIndex(({ pluginId }) => pluginId === selectedId),
  )
  const selected = columns[position]
  const sets = queries.map(
    ({ data }) => data && new Map(data.map((rule) => [rule.pluginId, rule])),
  )
  const loaded = sets.filter((set) => set !== undefined)
  const using = loaded.filter((set) => set.get(selected.pluginId)?.enabled).length

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b">
        <div className="min-w-0 flex-1 basis-72" aria-live="polite">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-medium break-words">{ruleName(selected)}</span>
            <ZapRiskBadge
              value={
                levels.find(({ rules }) => rules.includes(selected))?.risk ?? null
              }
            />
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            On in {using} of the {loaded.length}{" "}
            {loaded.length === 1 ? "policy" : "policies"} below
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {selected.alerts.length > 0 ? (
            <Button variant="ghost" size="sm" asChild>
              <Link href={ruleHref(selected.alerts[0].id)}>
                See the rule <ArrowUpRight data-icon="inline-end" />
              </Link>
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Previous rule"
            disabled={position === 0}
            onClick={() => setSelectedId(columns[position - 1].pluginId)}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            aria-label="Next rule"
            disabled={position === columns.length - 1}
            onClick={() => setSelectedId(columns[position + 1].pluginId)}
          >
            <ChevronRight />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="overflow-x-auto overscroll-x-contain">
          <div className="min-w-fit">
            <div aria-hidden className={ROW}>
              <span className={cn(NAME, "text-xs text-muted-foreground")}>
                {columns.length} rules, by risk
              </span>
              {levels.map(({ label, rules }) => (
                <span
                  key={label}
                  style={{ flexGrow: rules.length }}
                  className="basis-0 truncate text-xs font-medium"
                >
                  {/* A name does not fit above one or two squares: the legend has it. */}
                  {rules.length > 6 ? (
                    <>
                      {label}{" "}
                      <span className="text-muted-foreground">{rules.length}</span>
                    </>
                  ) : null}
                </span>
              ))}
            </div>
            <ul
              aria-label="Rules of each policy"
              onPointerOver={({ target }) => {
                const { rule } = (target as HTMLElement).dataset
                if (rule) setSelectedId(Number(rule))
              }}
            >
              {policies.map((policy, index) => (
                <li key={policy.id} className={ROW}>
                  <span className={NAME}>
                    <button
                      type="button"
                      onClick={() => onOpen(policy)}
                      className="block max-w-full truncate rounded-sm text-left text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
                    >
                      {policy.name}
                    </button>
                    <span className="block text-xs text-muted-foreground tabular-nums">
                      {policy.enabledRules} of{" "}
                      {policy.enabledRules + policy.disabledRules} on
                    </span>
                  </span>
                  {sets[index] ? (
                    <Squares
                      levels={levels}
                      set={sets[index]}
                      selected={selected.pluginId}
                    />
                  ) : queries[index].error ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void queries[index].refetch()}
                    >
                      Not loaded. Try again
                    </Button>
                  ) : (
                    <Skeleton className="h-5 flex-1" aria-busy="true" />
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <CoverageLegend levels={byRisk(known)} />
      </CardContent>
    </Card>
  )
}

const ROW = "flex items-center gap-2.5 rounded-lg py-1.5"
/** Stays in place while the squares scroll. */
const NAME =
  "sticky left-0 z-10 w-28 shrink-0 self-stretch bg-card pr-2 sm:w-44"

/** For the eye: the panel of the policy lists the same rules in words. */
const Squares = ({
  levels,
  set,
  selected,
}: {
  levels: RiskGroup[]
  set: RuleSet
  selected: number
}) =>
  levels.map(({ label, color, rules }) => (
    <span
      key={label}
      aria-hidden
      style={{ flexGrow: rules.length }}
      className="grid basis-0 auto-cols-[minmax(0.875rem,1fr)] grid-flow-col gap-0.5"
    >
      {rules.map(({ pluginId }) => (
        <Square
          key={pluginId}
          rule={set.get(pluginId)}
          color={color}
          data-rule={pluginId}
          className={cn(
            "h-6 cursor-crosshair",
            pluginId === selected && "ring-2 ring-foreground ring-offset-1 ring-offset-card",
          )}
        />
      ))}
    </span>
  ))
