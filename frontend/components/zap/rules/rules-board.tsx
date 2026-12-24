"use client"

import * as React from "react"

import { ListToolbar } from "@/components/data-table/list-toolbar"
import type { ListState } from "@/components/data-table/use-list-state"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { RULE_TYPES } from "@/components/zap/rules/rule-meta"
import { RISK_LEVELS } from "@/components/zap/zap-meta"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapRuleItem } from "@/lib/api/models"
import { useAllZapRules } from "@/lib/api/zap-rules"
import { cn } from "@/lib/utils"

/** Positioned: it also holds what only screen readers see, which would widen the page. */
const COLUMNS =
  "relative grid auto-cols-[minmax(13.5rem,1fr)] grid-flow-col gap-3 overflow-x-auto overscroll-x-contain pb-2 max-sm:auto-cols-[82%] max-sm:snap-x max-sm:snap-mandatory"

/** What to worry about first: one column per risk, with every alert that matches. */
export function RulesBoard({
  filters,
  list,
  toolbar,
  empty,
  onOpen,
}: {
  filters: Parameters<typeof useAllZapRules>[0]
  list: ListState
  toolbar: Pick<React.ComponentProps<typeof ListToolbar>, "searchLabel" | "filters">
  empty: React.ComponentProps<typeof EmptyState>
  onOpen: (rule: ZapRuleItem) => void
}) {
  const { data, error, refetch, isPlaceholderData } = useAllZapRules(filters)

  // Only the risks that hold something, so that the others have more room.
  const columns = React.useMemo(
    () =>
      RISK_LEVELS.map((level) => ({
        ...level,
        rules: (data ?? []).filter(({ risk }) => risk === level.risk).sort(byNature),
      })).filter(({ rules }) => rules.length > 0),
    [data],
  )

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar list={list} {...toolbar} />
      {error && !data ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <div className={COLUMNS} aria-busy="true" aria-label="Loading rules">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-96 rounded-3xl" />
          ))}
        </div>
      ) : data.length === 0 ? (
        list.isFiltered ? (
          <NoMatch onClear={list.reset} />
        ) : (
          <EmptyState {...empty} />
        )
      ) : (
        <>
          <div className={cn(COLUMNS, isPlaceholderData && "opacity-60")}>
            {columns.map(({ label, color, meaning, rules }) => (
              <section
                key={label}
                aria-label={`${label}: ${rules.length}`}
                className="flex max-h-[70dvh] min-h-64 snap-center flex-col overflow-hidden rounded-3xl border bg-muted/40"
              >
                <header className="border-b px-3.5 py-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">
                    <span aria-hidden className={cn("size-2.5 rounded-full", color)} />
                    {label}
                    <Badge variant="secondary" className="ml-auto tabular-nums">
                      {rules.length}
                    </Badge>
                  </h3>
                  <p className="mt-1 text-xs text-pretty text-muted-foreground">
                    {meaning}
                  </p>
                </header>
                <ul
                  className={cn(
                    "grid flex-1 content-start gap-2 overflow-y-auto overscroll-y-contain p-2",
                    columns.length === 1 && "sm:grid-cols-2 xl:grid-cols-4",
                  )}
                >
                  {rules.map((rule) => (
                    <li key={rule.id}>
                      <BoardItem rule={rule} onOpen={() => onOpen(rule)} />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          <p className="text-sm text-muted-foreground" role="status">
            {data.length} {data.length === 1 ? "alert" : "alerts"}
          </p>
        </>
      )}
    </div>
  )
}

/** Those that attack first, then by name. */
const byNature = (a: ZapRuleItem, b: ZapRuleItem) =>
  a.ruleType.localeCompare(b.ruleType) || a.name.localeCompare(b.name)

function BoardItem({ rule, onOpen }: { rule: ZapRuleItem; onOpen: () => void }) {
  const { icon: Icon } = RULE_TYPES[rule.ruleType]
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "flex h-full w-full flex-col gap-1.5 rounded-2xl border bg-card p-3 text-left shadow-xs transition-shadow outline-none hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/30",
        !rule.available && "border-dashed bg-transparent shadow-none",
      )}
    >
      <span className="line-clamp-3 text-sm leading-snug font-medium break-words">
        {rule.name}
      </span>
      <span className="mt-auto flex items-center gap-1.5 text-xs text-muted-foreground">
        <Icon aria-hidden className="size-3.5 shrink-0" />
        <span className="sr-only">
          {rule.ruleType === "ACTIVE" ? "Active" : "Passive"}
        </span>
        <span className="font-mono">{rule.alertRef}</span>
        {rule.cweId ? (
          <span className="ml-auto font-mono">CWE-{rule.cweId}</span>
        ) : null}
      </span>
    </button>
  )
}
