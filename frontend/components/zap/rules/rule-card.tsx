"use client"

import { ChevronDown, FileText } from "lucide-react"

import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import {
  AvailabilityBadge,
  ZapRiskBadge,
  ZapRuleTypeBadge,
} from "@/components/shared/badges"
import { ListCard } from "@/components/shared/list-card"
import { LoadError } from "@/components/shared/load-error"
import { RULE_TYPES } from "@/components/zap/rules/rule-meta"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapRuleItem } from "@/lib/api/models"
import { useZapRule } from "@/lib/api/zap-rules"
import { humanize } from "@/lib/utils"

export function RuleCard({
  rule,
  actions,
  onOpen,
}: {
  rule: ZapRuleItem
  actions: Action[]
  onOpen: () => void
}) {
  const { name, alertRef, ruleType, risk, available, pluginName } = rule
  const { addOnId, cweId, wascId, maturity } = rule
  const tags = [
    cweId && `CWE-${cweId}`,
    wascId && `WASC-${wascId}`,
    addOnId,
    maturity && humanize(maturity),
  ].filter(Boolean)
  return (
    <ListCard
      icon={RULE_TYPES[ruleType].icon}
      muted={!available}
      title={name}
      subtitle={`Alert ${alertRef}`}
      menu={<ActionsMenu label={`Actions for ${name}`} actions={actions} />}
      badges={
        <>
          <ZapRiskBadge value={risk} />
          <ZapRuleTypeBadge value={ruleType} />
          {available ? null : <AvailabilityBadge value="UNAVAILABLE" />}
        </>
      }
      note={`Scan rule: ${pluginName}`}
      updatedAt={rule.updatedAt}
      footer={
        <Button
          size="sm"
          className="w-full"
          aria-label={`View details of ${name}`}
          onClick={onOpen}
        >
          <FileText className="size-4" /> View details
        </Button>
      }
    >
      <div className="flex flex-wrap gap-1">
        {tags.map((tag) => (
          <Badge key={tag} variant="secondary" className="font-normal">
            {tag}
          </Badge>
        ))}
      </div>
      <Collapsible>
        <CollapsibleTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="group -mx-2.5 w-[calc(100%+1.25rem)] justify-between"
            aria-label={`What it detects for ${name}`}
          >
            What it detects
            <ChevronDown
              data-icon="inline-end"
              aria-hidden="true"
              className="group-data-[state=open]:rotate-180 motion-safe:transition-transform"
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <RulePreview id={rule.id} />
        </CollapsibleContent>
      </Collapsible>
    </ListCard>
  )
}

/** Asked for once opened, and shared with the panel and the page of the rule. */
function RulePreview({ id }: { id: string }) {
  const { data, error, refetch } = useZapRule(id)
  if (data) {
    return (
      <p className="line-clamp-6 pt-1 text-sm leading-relaxed wrap-anywhere text-muted-foreground">
        {data.description || "ZAP publishes no description of this alert."}
      </p>
    )
  }
  if (error) return <LoadError error={error} onRetry={() => void refetch()} />
  return <Skeleton className="h-16 w-full" aria-label="Loading description" />
}
