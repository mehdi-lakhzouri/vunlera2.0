"use client"

import { ListChecks } from "lucide-react"

import { ZapPolicyStatusBadge } from "@/components/shared/badges"
import {
  DetailField,
  DetailIcon,
  DetailSection,
  DetailSheet,
} from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import { PolicyCompatibility } from "@/components/zap/policies/policy-compatibility"
import { LIMITS, PolicySource } from "@/components/zap/policies/policy-meta"
import { PolicyRules } from "@/components/zap/policies/policy-rules"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { ZapPolicy, ZapPolicyItem } from "@/lib/api/models"
import { useZapPolicy } from "@/lib/api/zap-policies"
import { formatDateTime } from "@/lib/utils"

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
      description={`${current.enabledRules} of ${current.enabledRules + current.disabledRules} active rules on`}
      badges={<ZapPolicyStatusBadge value={current.status} />}
    >
      <Tabs defaultValue="overview" className="gap-4">
        <TabsList className="w-full">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="rules">Rules</TabsTrigger>
          <TabsTrigger value="compatibility">Compatibility</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="space-y-4">
          {data ? (
            <PolicyDetails policy={data} />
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

function PolicyDetails({ policy }: { policy: ZapPolicy }) {
  return (
    <>
      <DetailSection title="What it is for">
        <DetailField label="Description" wide>
          <span className="leading-relaxed font-normal">
            {policy.description ??
              "ZAP publishes no description of this policy."}
          </span>
        </DetailField>
        <DetailField label="Rules on">{String(policy.enabledRules)}</DetailField>
        <DetailField label="Rules off">
          {String(policy.disabledRules)}
        </DetailField>
        {policy.missingRules > 0 ? (
          <DetailField label="Rules missing in ZAP" wide>
            {policy.missingRules}
          </DetailField>
        ) : null}
      </DetailSection>

      <DetailSection title="Origin" description={LIMITS.source.text}>
        <DetailField label="Deduced from its name" wide>
          <PolicySource policy={policy} />
        </DetailField>
      </DetailSection>

      <DetailSection title="In ZAP">
        <DetailField label="ZAP version">{policy.zapVersion}</DetailField>
        <DetailField label="Last read">
          {formatDateTime(policy.lastSyncedAt)}
        </DetailField>
        <DetailField label="First seen">
          {formatDateTime(policy.createdAt)}
        </DetailField>
        <DetailField label="Last change">
          {formatDateTime(policy.updatedAt)}
        </DetailField>
        {policy.unavailableAt ? (
          <DetailField label="Unavailable since" wide>
            {formatDateTime(policy.unavailableAt)}
          </DetailField>
        ) : null}
        <DetailField label="Fingerprint of its configuration" mono wide>
          {policy.configurationHash}
        </DetailField>
      </DetailSection>
    </>
  )
}
