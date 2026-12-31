"use client"

import * as React from "react"
import { RotateCcw, Search } from "lucide-react"

import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { InfoTip } from "@/components/shared/info-tip"
import { LoadError } from "@/components/shared/load-error"
import { ZapRiskBadge } from "@/components/shared/badges"
import { ExternalLink } from "@/components/zap/rules/rule-details"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import { Toggle } from "@/components/ui/toggle"
import type { ZapRisk } from "@/lib/api/models"
import { isExperimental } from "@/lib/scan-attack"
import { humanize } from "@/lib/utils"

export interface ListedRule {
  pluginId: number
  name: string
  /** The most serious of its alerts. */
  risk: ZapRisk | null
  documentationUrl?: string | null
  /** Told when it is not a proven rule. */
  maturity?: string | null
}

/** The rules of ZAP that a scan runs, to search and to change one by one. */
export function RuleList<Rule extends ListedRule>({
  info,
  description,
  query,
  rules,
  isChanged,
  changes,
  onReset,
  empty,
  note,
  children,
}: {
  info: string
  description: string
  query: { error: unknown; isPending: boolean; refetch: () => unknown }
  rules: readonly Rule[]
  isChanged: (rule: Rule) => boolean
  /** How many rules this scan treats differently. */
  changes: number
  /** Undefined: only to read. */
  onReset?: () => void
  empty: React.ComponentProps<typeof EmptyState>
  /** Under its name. */
  note?: (rule: Rule) => React.ReactNode
  /** What can be done with one rule. */
  children: (rule: Rule) => React.ReactNode
}) {
  const [search, setSearch] = React.useState("")
  const [onlyChanged, setOnlyChanged] = React.useState(false)
  const wanted = search.trim().toLowerCase()
  const shown = rules.filter(
    (rule) =>
      (!wanted ||
        rule.name.toLowerCase().includes(wanted) ||
        String(rule.pluginId).includes(wanted)) &&
      (!onlyChanged || changes === 0 || isChanged(rule)),
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          Rules
          {rules.length > 0 ? <Badge variant="secondary">{rules.length}</Badge> : null}
          <InfoTip label="About the rules">{info}</InfoTip>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        {onReset && changes > 0 ? (
          <CardAction>
            <Button type="button" variant="ghost" size="sm" onClick={onReset}>
              <RotateCcw data-icon="inline-start" /> Reset {changes}
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <InputGroup className="h-9 min-w-48 flex-1 sm:max-w-sm">
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
            <InputGroupInput
              type="search"
              aria-label="Search the rules"
              placeholder="Search by name or number…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              // Enter would send the form.
              onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
            />
          </InputGroup>
          {changes > 0 ? (
            <Toggle
              variant="outline"
              size="sm"
              className="h-9"
              pressed={onlyChanged}
              onPressedChange={setOnlyChanged}
            >
              Changed only
            </Toggle>
          ) : null}
        </div>
        {query.error && rules.length === 0 ? (
          <LoadError error={query.error} onRetry={() => void query.refetch()} />
        ) : query.isPending ? (
          <Skeleton className="h-80 rounded-2xl" />
        ) : rules.length === 0 ? (
          <EmptyState {...empty} />
        ) : shown.length === 0 ? (
          <NoMatch
            onClear={() => {
              setSearch("")
              setOnlyChanged(false)
            }}
          />
        ) : (
          <ScrollArea className="h-80 rounded-2xl border">
            <ul className="divide-y">
              {shown.map((rule) => (
                <li
                  key={rule.pluginId}
                  className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2"
                >
                  <div className="min-w-0 flex-1 max-sm:basis-full">
                    <p className="text-sm font-medium break-words">{rule.name}</p>
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-mono">{rule.pluginId}</span>
                      {rule.maturity && isExperimental(rule.maturity) ? (
                        <Badge variant="outline">{humanize(rule.maturity)}</Badge>
                      ) : null}
                      {rule.documentationUrl ? (
                        <ExternalLink href={rule.documentationUrl}>
                          <span className="text-xs">Documentation</span>
                        </ExternalLink>
                      ) : null}
                    </p>
                    {note?.(rule)}
                  </div>
                  <ZapRiskBadge value={rule.risk} />
                  {children(rule)}
                </li>
              ))}
            </ul>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}
