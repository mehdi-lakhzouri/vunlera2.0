"use client"

import { FileText, Library, Radar, Wrench } from "lucide-react"

import {
  AvailabilityBadge,
  ZapRiskBadge,
  ZapRuleTypeBadge,
} from "@/components/shared/badges"
import { DetailIcon, DetailSheet } from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import {
  DocumentationButton,
  FullPageButton,
  RuleFinding,
  RuleFix,
  RuleGlance,
  ruleHref,
  RuleInZap,
  RuleNature,
  RuleSources,
  RuleStandards,
} from "@/components/zap/rules/rule-details"
import { RULE_TYPES } from "@/components/zap/rules/rule-meta"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { ZapRule, ZapRuleItem } from "@/lib/api/models"
import { useZapRule } from "@/lib/api/zap-rules"

export function RuleSheet({
  rule,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  rule: ZapRuleItem
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const { data, error, refetch } = useZapRule(rule.id, open)
  const current = data ?? rule
  const { icon: Icon } = RULE_TYPES[current.ruleType]

  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      media={
        <DetailIcon>
          <Icon aria-hidden="true" />
        </DetailIcon>
      }
      title={current.name}
      description={`Alert ${current.alertRef}`}
      badges={
        <>
          <ZapRiskBadge value={current.risk} />
          <ZapRuleTypeBadge value={current.ruleType} />
          <AvailabilityBadge
            value={current.available ? "AVAILABLE" : "UNAVAILABLE"}
          />
        </>
      }
      footer={
        <>
          <FullPageButton href={ruleHref(rule.id)} />
          <div className="ml-auto">
            <DocumentationButton href={current.documentationUrl} />
          </div>
        </>
      }
    >
      {data ? (
        <RuleTabs rule={data} />
      ) : error ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <div
          className="flex flex-col gap-4"
          aria-busy="true"
          aria-label="Loading rule details"
        >
          <Skeleton className="h-8 rounded-2xl" />
          <Skeleton className="h-40 rounded-3xl" />
          <Skeleton className="h-48 rounded-3xl" />
        </div>
      )}
    </DetailSheet>
  )
}

function RuleTabs({ rule }: { rule: ZapRule }) {
  return (
    <Tabs defaultValue="overview" className="gap-4">
      <TabsList className="w-full" aria-label="Rule details">
        <TabsTrigger value="overview">
          <FileText className="hidden sm:block" /> Overview
        </TabsTrigger>
        <TabsTrigger value="fix">
          <Wrench className="hidden sm:block" /> Fix
        </TabsTrigger>
        <TabsTrigger value="standards">
          <Library className="hidden sm:block" /> Standards
        </TabsTrigger>
        <TabsTrigger value="zap">
          <Radar className="hidden sm:block" /> In ZAP
        </TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="space-y-4">
        <RuleGlance rule={rule} />
        <RuleFinding rule={rule} />
        <RuleNature rule={rule} />
      </TabsContent>
      <TabsContent value="fix" className="space-y-4">
        <RuleFix rule={rule} />
        <RuleSources rule={rule} />
      </TabsContent>
      <TabsContent value="standards" className="space-y-4">
        <RuleStandards rule={rule} />
      </TabsContent>
      <TabsContent value="zap" className="space-y-4">
        <RuleInZap rule={rule} />
      </TabsContent>
    </Tabs>
  )
}
