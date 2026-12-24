"use client"

import { FileText, ListChecks, ShieldCheck, SlidersHorizontal } from "lucide-react"

import { ZapPolicyStatusBadge } from "@/components/shared/badges"
import { DetailIcon, DetailSheet } from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import { PolicyCompatibility } from "@/components/zap/policies/policy-compatibility"
import {
  describePolicy,
  PolicyCoverage,
  policyHref,
  PolicyInZap,
  PolicyOrigin,
} from "@/components/zap/policies/policy-details"
import { SOURCES } from "@/components/zap/policies/policy-meta"
import { PolicyRules } from "@/components/zap/policies/policy-rules"
import { FullPageButton } from "@/components/zap/rules/rule-details"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { ZapPolicyItem } from "@/lib/api/models"
import { useZapPolicy } from "@/lib/api/zap-policies"

export function PolicySheet({
  policy,
  open,
  onOpenChange,
  onCloseAutoFocus,
}: {
  policy: ZapPolicyItem
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus: (event: Event) => void
}) {
  const { data, error, refetch } = useZapPolicy(policy.id, open)
  const current = data ?? policy
  return (
    <DetailSheet
      open={open}
      onOpenChange={onOpenChange}
      onCloseAutoFocus={onCloseAutoFocus}
      media={
        <DetailIcon>
          <ListChecks aria-hidden="true" />
        </DetailIcon>
      }
      title={current.name}
      description={describePolicy(current)}
      badges={
        <>
          <ZapPolicyStatusBadge value={current.status} />
          <Badge variant="secondary">{SOURCES[current.source].label}</Badge>
          <Badge variant="outline">
            {current.enabledRules} of{" "}
            {current.enabledRules + current.disabledRules} rules on
          </Badge>
        </>
      }
      footer={<FullPageButton href={policyHref(policy.id)} />}
    >
      <Tabs defaultValue="overview" className="gap-4">
        <TabsList className="w-full" aria-label="Policy details">
          <TabsTrigger value="overview">
            <FileText className="hidden sm:block" /> Overview
          </TabsTrigger>
          <TabsTrigger value="rules">
            <SlidersHorizontal className="hidden sm:block" /> Rules
          </TabsTrigger>
          <TabsTrigger value="compatibility">
            <ShieldCheck className="hidden sm:block" /> Compatibility
          </TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="space-y-4">
          <PolicyCoverage policyId={policy.id} />
          {data ? (
            <>
              <PolicyOrigin policy={data} />
              <PolicyInZap policy={data} />
            </>
          ) : error ? (
            <LoadError error={error} onRetry={() => void refetch()} />
          ) : (
            <Skeleton
              className="h-64 rounded-3xl"
              aria-busy="true"
              aria-label="Loading policy details"
            />
          )}
        </TabsContent>
        <TabsContent value="rules">
          <PolicyRules policyId={policy.id} />
        </TabsContent>
        <TabsContent value="compatibility">
          <PolicyCompatibility policyId={policy.id} />
        </TabsContent>
      </Tabs>
    </DetailSheet>
  )
}
