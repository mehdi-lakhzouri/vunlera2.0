"use client"

import * as React from "react"
import { BookOpenCheck } from "lucide-react"

import { RuleList, type ListedRule } from "@/components/scans/wizard/rule-list"
import { Badge } from "@/components/ui/badge"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import type { PassiveRule, ZapRisk, ZapRuleItem } from "@/lib/api/models"
import { useAllZapRules } from "@/lib/api/zap-rules"
import { isExperimental } from "@/lib/scan-attack"
import { humanize } from "@/lib/utils"

type Threshold = PassiveRule["alertThreshold"]

/** The API accepts no more. */
const MAX = 200
const SAME = "SAME"
const THRESHOLDS: Threshold[] = ["OFF", "LOW", "MEDIUM", "HIGH"]
const RISKS: (ZapRisk | null)[] = ["HIGH", "MEDIUM", "LOW", "INFORMATIONAL", null]

/** The catalog lists alerts, and ZAP is told about rules: several share one. */
function toRules(items: readonly ZapRuleItem[]): ListedRule[] {
  const rules = new Map<number, ListedRule>()
  for (const { pluginId, pluginName, risk, documentationUrl, maturity } of items) {
    const known = rules.get(pluginId)
    if (!known) {
      rules.set(pluginId, {
        pluginId,
        name: pluginName,
        risk,
        documentationUrl,
        maturity,
      })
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
  const query = useAllZapRules({ type: "PASSIVE", available: true })
  const rules = React.useMemo(() => toRules(query.data ?? []), [query.data])

  const exceptionOf = ({ pluginId }: ListedRule) =>
    exceptions.find((rule) => rule.pluginId === pluginId)?.alertThreshold
  const choose = (pluginId: number, next: string) =>
    onChange?.([
      ...exceptions.filter((rule) => rule.pluginId !== pluginId),
      ...(next === SAME ? [] : [{ pluginId, alertThreshold: next as Threshold }]),
    ])

  return (
    <RuleList
      info="Each rule looks for one weakness in the answers. Turn one off when it only reports noise for this application."
      description={
        onChange
          ? "All of them run, except the Beta and Alpha ones: choose those yourself. Change the ones that do not suit this application."
          : "All of them run with the sensitivity above, except the Beta and Alpha ones that nobody chose."
      }
      query={query}
      rules={rules}
      isChanged={(rule) => !!exceptionOf(rule)}
      changes={exceptions.length}
      onReset={onChange && (() => onChange([]))}
      empty={{
        icon: BookOpenCheck,
        title: "The catalog of rules is empty",
        description:
          "ZAP still runs its passive rules. An administrator reads them from the ZAP page to list them here.",
      }}
    >
      {(rule) => {
        const value = exceptionOf(rule)
        const usual = isExperimental(rule.maturity) ? "OFF" : threshold
        return onChange ? (
          <Select
            value={value ?? SAME}
            onValueChange={(next) => choose(rule.pluginId, next)}
          >
            <SelectTrigger
              size="sm"
              aria-label={`Sensitivity of ${rule.name}`}
              disabled={exceptions.length >= MAX && !value}
              className="w-40 shrink-0"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                <SelectItem value={SAME}>Default ({humanize(usual)})</SelectItem>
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
            {humanize(value ?? usual)}
          </Badge>
        )
      }}
    </RuleList>
  )
}
