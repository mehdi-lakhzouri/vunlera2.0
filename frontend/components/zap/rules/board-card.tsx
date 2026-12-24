"use client"

import * as React from "react"
import { ChevronDown, MoreHorizontal } from "lucide-react"

import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import {
  shortName,
  stackName,
  type Grouping,
} from "@/components/zap/rules/board-groups"
import { RULE_TYPES } from "@/components/zap/rules/rule-meta"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import type { ZapRuleItem } from "@/lib/api/models"
import { cn, humanize } from "@/lib/utils"

const CARD =
  "group/card relative rounded-2xl border bg-card shadow-xs transition-shadow hover:shadow-md has-focus-visible:ring-3 has-focus-visible:ring-ring/30"
/** The whole card is its target. Under the header of a lane, it scrolls into view. */
const TITLE =
  "block w-full scroll-mt-12 scroll-mb-3 text-left text-sm leading-snug font-medium break-words outline-none after:absolute after:inset-0 after:rounded-2xl"

interface CardProps {
  grouping: Grouping
  /** One card is reached with Tab, the others with the arrows. */
  tabbable: boolean
  onOpen: (rule: ZapRuleItem) => void
}

/** What one scan rule can report here: an alert, or several in a stack. */
export function BoardCard({
  alerts,
  actions,
  ...props
}: CardProps & {
  alerts: ZapRuleItem[]
  actions: (rule: ZapRuleItem) => Action[]
}) {
  return alerts.length > 1 ? (
    <Stack alerts={alerts} {...props} />
  ) : (
    <Single rule={alerts[0]} actions={actions} {...props} />
  )
}

/** Names a card for the arrows of the keyboard. */
export const cardId = (alerts: ZapRuleItem[]) => alerts[0].id

function Single({
  rule,
  actions,
  grouping,
  tabbable,
  onOpen,
}: CardProps & {
  rule: ZapRuleItem
  actions: (rule: ZapRuleItem) => Action[]
}) {
  return (
    <article
      className={cn(CARD, "p-3", !rule.available && "border-dashed bg-transparent")}
    >
      <button
        type="button"
        data-card={cardId([rule])}
        tabIndex={tabbable ? 0 : -1}
        onClick={() => onOpen(rule)}
        className={cn(TITLE, "pr-6", !rule.available && "text-muted-foreground")}
      >
        {rule.name}
      </button>
      <Facts alerts={[rule]} grouping={grouping} />
      {/* Always there on a touch screen, which has no hover. */}
      <div className="absolute top-1.5 right-1.5 z-1 opacity-0 transition-opacity group-hover/card:opacity-100 focus-within:opacity-100 has-data-[state=open]:opacity-100 pointer-coarse:opacity-100">
        <ActionsMenu label={`Actions for ${rule.name}`} actions={actions(rule)}>
          <Button
            variant="ghost"
            size="icon-sm"
            tabIndex={tabbable ? 0 : -1}
            aria-label={`Actions for ${rule.name}`}
          >
            <MoreHorizontal className="size-4" />
          </Button>
        </ActionsMenu>
      </div>
    </article>
  )
}

function Stack({
  alerts,
  grouping,
  tabbable,
  onOpen,
}: CardProps & { alerts: ZapRuleItem[] }) {
  return (
    <Collapsible className="group/stack relative isolate pb-2 data-[state=open]:pb-0">
      {/* The cards underneath. They are dealt when it opens. */}
      <span
        aria-hidden
        className="absolute inset-x-3 bottom-0 -z-2 h-6 rounded-2xl border bg-card/60 transition-[bottom,opacity] group-data-[state=open]/stack:bottom-2 group-data-[state=open]/stack:opacity-0"
      />
      <span
        aria-hidden
        className="absolute inset-x-1.5 bottom-1 -z-1 h-6 rounded-2xl border bg-card transition-[bottom,opacity] group-data-[state=open]/stack:bottom-2 group-data-[state=open]/stack:opacity-0"
      />
      <article className={cn(CARD, "overflow-hidden")}>
        <div className="relative p-3">
          <CollapsibleTrigger
            data-card={cardId(alerts)}
            tabIndex={tabbable ? 0 : -1}
            className={TITLE}
          >
            {stackName(alerts)}
          </CollapsibleTrigger>
          <Facts alerts={alerts} grouping={grouping} />
        </div>
        <CollapsibleContent>
          <ul aria-label={`Alerts of ${stackName(alerts)}`} className="border-t p-1.5">
            {alerts.map((rule) => (
              <li key={rule.id}>
                <button
                  type="button"
                  data-card
                  onClick={() => onOpen(rule)}
                  className="flex w-full scroll-mt-12 items-baseline gap-2 rounded-xl px-2 py-1.5 text-left text-xs outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:ring-inset"
                >
                  <span className="min-w-0 flex-1 break-words">
                    {shortName(rule) ?? "Alert"}
                  </span>
                  <span className="font-mono text-muted-foreground">
                    {rule.alertRef}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </CollapsibleContent>
      </article>
    </Collapsible>
  )
}

/** What tells two cards apart. Not what their column or their lane already says. */
function Facts({
  alerts,
  grouping,
}: {
  alerts: ZapRuleItem[]
  grouping: Grouping
}) {
  const [{ alertRef, pluginId, cweId, maturity, ruleType, available }] = alerts
  const stacked = alerts.length > 1
  const type = RULE_TYPES[ruleType]
  const sameCwe = alerts.every((alert) => alert.cweId === cweId)
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      {grouping === "maturity" || grouping === "addOn" ? (
        <type.icon
          role="img"
          aria-label={humanize(ruleType)}
          className="size-3.5 shrink-0"
        />
      ) : null}
      <span className="font-mono">{stacked ? pluginId : alertRef}</span>
      {cweId && sameCwe ? <span className="font-mono">CWE-{cweId}</span> : null}
      {available ? null : <Badge variant="outline">Gone from ZAP</Badge>}
      {/* Said when it matters: expect more wrong results. */}
      {grouping !== "maturity" && maturity && maturity !== "release" ? (
        <Badge variant="outline">{humanize(maturity)}</Badge>
      ) : null}
      {stacked ? (
        <Badge
          variant="outline"
          className="ml-auto gap-1 border-transparent bg-muted pr-1.5 tabular-nums"
        >
          {alerts.length} alerts
          <ChevronDown
            aria-hidden
            className="transition-transform group-data-[state=open]/stack:rotate-180"
          />
        </Badge>
      ) : null}
    </div>
  )
}
