"use client"

import * as React from "react"
import { FoldHorizontal, UnfoldHorizontal } from "lucide-react"

import {
  lanesOf,
  type Grouping,
  type RuleGroup,
} from "@/components/zap/rules/board-groups"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ZapRuleItem } from "@/lib/api/models"
import { cn } from "@/lib/utils"

const FRAME =
  "animate-in overflow-hidden rounded-3xl border bg-sidebar duration-200 fade-in motion-reduce:animate-none"

const countOf = ({ length }: ZapRuleItem[]) =>
  `${length} ${length === 1 ? "alert" : "alerts"}`

const Dot = ({ color }: { color: string }) => (
  <span aria-hidden className={cn("size-2.5 shrink-0 rounded-full", color)} />
)

/** One value of what the board is grouped by, and its cards. */
export function BoardColumn({
  column,
  grouping,
  onFold,
  children,
}: {
  column: RuleGroup
  grouping: Grouping
  onFold: () => void
  /** The cards of a lane. */
  children: (rules: ZapRuleItem[]) => React.ReactNode
}) {
  const { label, meaning, color, tint, icon: Icon, rules } = column
  const lanes = lanesOf(rules, grouping)
  return (
    <section
      data-column={column.id}
      aria-label={`${label}: ${countOf(rules)}`}
      className={cn(
        FRAME,
        "@container flex max-h-[calc(100dvh-8rem)] min-h-80 min-w-61 flex-1 basis-0 snap-center flex-col max-sm:min-w-[82%]",
      )}
    >
      <header className={cn("border-b px-3.5 pt-2.5 pb-3", tint)}>
        <div className="flex items-center gap-2">
          {color ? <Dot color={color} /> : null}
          {Icon ? <Icon aria-hidden className="size-4 text-muted-foreground" /> : null}
          <h3 className="min-w-0 truncate text-sm font-semibold">{label}</h3>
          <Badge variant="outline" className="bg-background tabular-nums">
            {rules.length}
          </Badge>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Fold ${label}`}
            title="Fold this column"
            onClick={onFold}
            className="-mr-1.5 ml-auto text-muted-foreground"
          >
            <FoldHorizontal />
          </Button>
        </div>
        {meaning ? (
          <p className="mt-0.5 text-xs text-pretty text-muted-foreground @max-md:min-h-8">
            {meaning}
          </p>
        ) : null}
      </header>
      <div className="flex-1 overflow-y-auto overscroll-y-contain px-2 pb-3 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin]">
        {lanes.map(({ id, label, color, icon: Icon, rules }) => (
          <div key={id}>
            <h4 className="sticky top-0 z-10 flex items-center gap-1.5 bg-sidebar/95 px-1.5 pt-3 pb-2 text-xs font-medium text-muted-foreground backdrop-blur">
              {color ? <Dot color={cn(color, "size-2")} /> : null}
              {Icon ? <Icon aria-hidden className="size-3.5" /> : null}
              {label}
              <span className="tabular-nums">{rules.length}</span>
            </h4>
            <ul className="grid items-start gap-2 @xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4">
              {children(rules)}
            </ul>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Folded, or with nothing to show: it keeps its place, and gives its width. */
export function FoldedColumn({
  column,
  onUnfold,
}: {
  column: RuleGroup
  onUnfold: () => void
}) {
  const { label, color, icon: Icon, rules } = column
  const empty = rules.length === 0
  return (
    <section
      data-column={column.id}
      aria-label={`${label}: ${countOf(rules)}`}
      className={cn(FRAME, "flex w-12 shrink-0 snap-center", empty && "border-dashed")}
    >
      <button
        type="button"
        data-card
        disabled={empty}
        aria-label={`Unfold ${label}`}
        title={empty ? undefined : "Unfold this column"}
        onClick={onUnfold}
        className="group/rail flex w-full flex-col items-center gap-3 rounded-3xl py-3.5 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:ring-inset enabled:hover:bg-muted disabled:opacity-50"
      >
        {color ? <Dot color={color} /> : null}
        {Icon ? <Icon aria-hidden className="size-4 text-muted-foreground" /> : null}
        <Badge variant="outline" className="bg-background tabular-nums">
          {rules.length}
        </Badge>
        <span className="font-semibold [writing-mode:vertical-rl]">{label}</span>
        {empty ? null : (
          <UnfoldHorizontal
            aria-hidden
            className="mt-auto size-4 text-muted-foreground"
          />
        )}
      </button>
    </section>
  )
}
