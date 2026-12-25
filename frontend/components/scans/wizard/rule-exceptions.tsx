"use client"

import * as React from "react"
import { BookOpenCheck, RotateCcw, Search } from "lucide-react"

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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Toggle } from "@/components/ui/toggle"
import type { PassiveRule, ZapRisk, ZapRuleItem } from "@/lib/api/models"
import { useAllZapRules } from "@/lib/api/zap-rules"
import { humanize } from "@/lib/utils"

type Threshold = PassiveRule["alertThreshold"]

/** The API accepts no more. */
const MAX = 200
const SAME = "SAME"
const THRESHOLDS: Threshold[] = ["OFF", "LOW", "MEDIUM", "HIGH"]
const RISKS: (ZapRisk | null)[] = ["HIGH", "MEDIUM", "LOW", "INFORMATIONAL", null]

interface Rule {
  pluginId: number
  name: string
  /** The most serious of its alerts. */
  risk: ZapRisk | null
  documentationUrl: string | null
}

/** The catalog lists alerts, and ZAP is told about rules: several share one. */
function toRules(items: readonly ZapRuleItem[]): Rule[] {
  const rules = new Map<number, Rule>()
  for (const { pluginId, pluginName, risk, documentationUrl } of items) {
    const known = rules.get(pluginId)
    if (!known) {
      rules.set(pluginId, { pluginId, name: pluginName, risk, documentationUrl })
    } else if (RISKS.indexOf(risk) < RISKS.indexOf(known.risk)) {
      known.risk = risk
    }
  }
  return [...rules.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** The passive rules of ZAP, and those that this scan treats differently. */
export function RuleExceptions({
  rules: exceptions,
  threshold,
  onChange,
}: {
  rules: readonly PassiveRule[]
  /** Of all the others. */
  threshold: Threshold
  /** Undefined: only to read. */
  onChange?: (rules: PassiveRule[]) => void
}) {
  const [search, setSearch] = React.useState("")
  const [onlyChanged, setOnlyChanged] = React.useState(false)
  const query = useAllZapRules({ type: "PASSIVE", available: true })
  const rules = React.useMemo(() => toRules(query.data ?? []), [query.data])

  const exceptionOf = (pluginId: number) =>
    exceptions.find((rule) => rule.pluginId === pluginId)?.alertThreshold
  const choose = (pluginId: number, next: string) =>
    onChange?.([
      ...exceptions.filter((rule) => rule.pluginId !== pluginId),
      ...(next === SAME ? [] : [{ pluginId, alertThreshold: next as Threshold }]),
    ])

  const wanted = search.trim().toLowerCase()
  const shown = rules.filter(
    ({ pluginId, name }) =>
      (!wanted ||
        name.toLowerCase().includes(wanted) ||
        String(pluginId).includes(wanted)) &&
      (!onlyChanged || exceptionOf(pluginId)),
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          Rules
          {rules.length > 0 ? <Badge variant="secondary">{rules.length}</Badge> : null}
          <InfoTip label="About the rules">
            Each rule looks for one weakness in the answers. Turn one off when it only
            reports noise for this application.
          </InfoTip>
        </CardTitle>
        <CardDescription>
          {onChange
            ? "All of them run. Change the ones that do not suit this application."
            : "All of them run, with the sensitivity above."}
        </CardDescription>
        {onChange && exceptions.length > 0 ? (
          <CardAction>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => onChange([])}
            >
              <RotateCcw data-icon="inline-start" /> Reset {exceptions.length}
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
          {exceptions.length > 0 ? (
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
        {query.error && !query.data ? (
          <LoadError error={query.error} onRetry={() => void query.refetch()} />
        ) : query.isPending ? (
          <Skeleton className="h-80 rounded-2xl" />
        ) : rules.length === 0 ? (
          <EmptyState
            icon={BookOpenCheck}
            title="The catalog of rules is empty"
            description="ZAP still runs its passive rules. An administrator reads them from the ZAP page to list them here."
          />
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
                <RuleRow
                  key={rule.pluginId}
                  rule={rule}
                  value={exceptionOf(rule.pluginId)}
                  threshold={threshold}
                  full={exceptions.length >= MAX}
                  onChoose={
                    onChange ? (next) => choose(rule.pluginId, next) : undefined
                  }
                />
              ))}
            </ul>
          </ScrollArea>
        )}
      </CardContent>
    </Card>
  )
}

function RuleRow({
  rule: { pluginId, name, risk, documentationUrl },
  value,
  threshold,
  full,
  onChoose,
}: {
  rule: Rule
  value: Threshold | undefined
  threshold: Threshold
  full: boolean
  onChoose?: (value: string) => void
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
      <div className="min-w-0 flex-1 max-sm:basis-full">
        <p className="text-sm font-medium break-words">{name}</p>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-mono">{pluginId}</span>
          {documentationUrl ? (
            <ExternalLink href={documentationUrl}>
              <span className="text-xs">Documentation</span>
            </ExternalLink>
          ) : null}
        </p>
      </div>
      <ZapRiskBadge value={risk} />
      {onChoose ? (
        <Select value={value ?? SAME} onValueChange={onChoose}>
          <SelectTrigger
            size="sm"
            aria-label={`Sensitivity of ${name}`}
            disabled={full && !value}
            className="w-40 shrink-0"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value={SAME}>Default ({humanize(threshold)})</SelectItem>
              {THRESHOLDS.map((option) => (
                <SelectItem key={option} value={option}>
                  {humanize(option)}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      ) : (
        <Badge variant={value ? "secondary" : "outline"}>
          {humanize(value ?? threshold)}
        </Badge>
      )}
    </li>
  )
}
