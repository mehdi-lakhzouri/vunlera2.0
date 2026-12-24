"use client"

import * as React from "react"
import { flushSync } from "react-dom"

import { ListToolbar } from "@/components/data-table/list-toolbar"
import type { ListState } from "@/components/data-table/use-list-state"
import type { Action } from "@/components/shared/actions-menu"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { BoardCard, cardId } from "@/components/zap/rules/board-card"
import { BoardColumn, FoldedColumn } from "@/components/zap/rules/board-column"
import {
  columnsOf,
  GROUPINGS,
  lanesOf,
  stacksOf,
  type Grouping,
} from "@/components/zap/rules/board-groups"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapRuleItem } from "@/lib/api/models"
import { useAllZapRules } from "@/lib/api/zap-rules"
import { cn } from "@/lib/utils"

/** Positioned: it also holds what only screen readers see, which would widen the page. */
const BOARD =
  "relative flex gap-3 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-color:var(--border)_transparent] [scrollbar-width:thin] max-sm:snap-x max-sm:snap-mandatory"

/**
 * Every alert that matches, side by side. The cards do not move from one column to
 * another: ZAP decides what they are.
 */
export function RulesBoard({
  filters,
  grouping,
  onGroupingChange,
  list,
  toolbar,
  empty,
  actions,
  onOpen,
}: {
  filters: Parameters<typeof useAllZapRules>[0]
  grouping: Grouping
  onGroupingChange: (grouping: Grouping) => void
  list: ListState
  toolbar: Pick<React.ComponentProps<typeof ListToolbar>, "searchLabel" | "filters">
  empty: React.ComponentProps<typeof EmptyState>
  actions: (rule: ZapRuleItem) => Action[]
  onOpen: (rule: ZapRuleItem) => void
}) {
  const { data, error, refetch, isPlaceholderData } = useAllZapRules(filters)

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar list={list} {...toolbar}>
        <Select
          value={grouping}
          onValueChange={(next) => onGroupingChange(next as Grouping)}
        >
          <SelectTrigger aria-label="Group by" className="h-9">
            <span className="text-muted-foreground">Group by</span>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(GROUPINGS).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </ListToolbar>

      {error && !data ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : !data ? (
        <div className={BOARD} aria-busy="true" aria-label="Loading rules">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-96 min-w-61 flex-1 rounded-3xl" />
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
          <Columns
            // What is folded only makes sense for these columns.
            key={grouping}
            rules={data}
            grouping={grouping}
            actions={actions}
            onOpen={onOpen}
            className={cn(isPlaceholderData && "opacity-60")}
          />
          <div className="flex items-center justify-between gap-4 text-sm text-muted-foreground">
            <p role="status">
              {data.length} {data.length === 1 ? "alert" : "alerts"}
            </p>
            <p className="flex items-center gap-2 text-xs pointer-coarse:hidden max-sm:hidden">
              <KbdGroup>
                <Kbd>←</Kbd>
                <Kbd>↑</Kbd>
                <Kbd>↓</Kbd>
                <Kbd>→</Kbd>
              </KbdGroup>
              to go from card to card
            </p>
          </div>
        </>
      )}
    </div>
  )
}

function Columns({
  rules,
  grouping,
  actions,
  onOpen,
  className,
}: {
  rules: ZapRuleItem[]
  grouping: Grouping
  actions: (rule: ZapRuleItem) => Action[]
  onOpen: (rule: ZapRuleItem) => void
  className?: string
}) {
  // Those without a value come last, and matter least.
  const [folded, setFolded] = React.useState(() => new Set(["none"]))
  const [current, setCurrent] = React.useState<string>()

  const columns = React.useMemo(
    () => columnsOf(rules, grouping),
    [rules, grouping],
  )
  const filled = columns.filter((column) => column.rules.length > 0)
  const isOpen = ({ id, rules }: (typeof columns)[number]) =>
    rules.length > 0 && (!folded.has(id) || filled.length === 1)

  const board = React.useRef<HTMLDivElement>(null)
  const toggle = (id: string) => {
    flushSync(() =>
      setFolded((before) => {
        const after = new Set(before)
        if (!after.delete(id)) after.add(id)
        return after
      }),
    )
    // The button that was pressed is gone.
    const column = board.current?.querySelector(`[data-column="${CSS.escape(id)}"]`)
    if (column) cardsIn(column)[0]?.focus({ preventScroll: true })
  }

  // Tab stops once in the board: on the last card used, or else on the first one.
  const cards = columns
    .filter(isOpen)
    .flatMap((column) => lanesOf(column.rules, grouping))
    .flatMap((lane) => stacksOf(lane.rules).map(cardId))
  const tabbable = current && cards.includes(current) ? current : cards[0]

  return (
    <div
      ref={board}
      className={cn(BOARD, className)}
      onKeyDown={moveWithArrows}
      onFocus={({ target }) => {
        const { card } = (target as HTMLElement).dataset
        if (card && cards.includes(card)) setCurrent(card)
      }}
    >
      {columns.map((column) =>
        isOpen(column) ? (
          <BoardColumn
            key={column.id}
            column={column}
            grouping={grouping}
            onFold={() => toggle(column.id)}
          >
            {(rules) =>
              stacksOf(rules).map((alerts) => (
                <li key={cardId(alerts)}>
                  <BoardCard
                    alerts={alerts}
                    grouping={grouping}
                    actions={actions}
                    tabbable={cardId(alerts) === tabbable}
                    onOpen={onOpen}
                  />
                </li>
              ))
            }
          </BoardColumn>
        ) : (
          <FoldedColumn
            key={column.id}
            column={column}
            onUnfold={() => toggle(column.id)}
          />
        ),
      )}
    </div>
  )
}

const cardsIn = (column: Element) => [
  ...column.querySelectorAll<HTMLElement>("[data-card]:not(:disabled)"),
]

/** Up and down in a column. Left and right, to the card at the same height. */
function moveWithArrows(event: React.KeyboardEvent<HTMLElement>) {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const card = (event.target as Element).closest<HTMLElement>("[data-card]")
  const column = card?.closest("[data-column]")
  if (!card || !column) return

  const own = cardsIn(column)
  const beside = (step: 1 | -1) => {
    const columns = [...event.currentTarget.querySelectorAll("[data-column]")]
    let index = columns.indexOf(column) + step
    while (columns[index] && cardsIn(columns[index]).length === 0) index += step
    if (!columns[index]) return undefined
    const { top } = card.getBoundingClientRect()
    const distance = (other: HTMLElement) =>
      Math.abs(other.getBoundingClientRect().top - top)
    return cardsIn(columns[index]).reduce((best, other) =>
      distance(other) < distance(best) ? other : best,
    )
  }

  const moves: Record<string, () => HTMLElement | undefined> = {
    ArrowDown: () => own[own.indexOf(card) + 1],
    ArrowUp: () => own[own.indexOf(card) - 1],
    ArrowRight: () => beside(1),
    ArrowLeft: () => beside(-1),
    Home: () => own[0],
    End: () => own.at(-1),
  }
  const move = moves[event.key]
  if (!move) return
  event.preventDefault()
  move()?.focus()
}
