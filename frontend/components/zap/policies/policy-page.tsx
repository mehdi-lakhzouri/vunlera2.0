"use client"

import {
  CircleOff,
  CirclePlus,
  Link2Off,
  ListChecks,
  SearchX,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Unplug,
  Zap,
} from "lucide-react"

import { ZapPolicyStatusBadge } from "@/components/shared/badges"
import { DetailPage, DetailPageFallback } from "@/components/shared/detail-page"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { byRisk } from "@/components/zap/policies/coverage"
import { PolicyCompatibility } from "@/components/zap/policies/policy-compatibility"
import {
  describePolicy,
  PolicyCoverage,
  PolicyInZap,
  PolicyOrigin,
} from "@/components/zap/policies/policy-details"
import { SOURCES } from "@/components/zap/policies/policy-meta"
import { PolicyRulesTable } from "@/components/zap/policies/policy-rules-table"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { ZapPolicy } from "@/lib/api/models"
import {
  useZapPolicy,
  useZapPolicyCompatibility,
  useZapPolicyRuleSets,
} from "@/lib/api/zap-policies"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"

const BACK = { href: tabHref(ZAP_PAGE, "policies"), label: "All policies" }

/** Everything known of one policy, on a page that one can share. */
export function PolicyPage({ id }: { id: string }) {
  const { data: policy, error, refetch } = useZapPolicy(id)
  if (!policy) {
    return (
      <DetailPageFallback
        error={error}
        onRetry={() => void refetch()}
        back={BACK}
        missing={{
          icon: SearchX,
          title: "This policy does not exist",
          description: "It may come from another ZAP. Look for it in the catalog.",
        }}
      />
    )
  }

  return (
    <DetailPage
      back={BACK}
      icon={ListChecks}
      title={policy.name}
      description={describePolicy(policy)}
      badges={
        <>
          <ZapPolicyStatusBadge value={policy.status} />
          <Badge variant="secondary">{SOURCES[policy.source].label}</Badge>
        </>
      }
    >
      <Figures policy={policy} />
      <PolicyCoverage policyId={id} />
      <Tabs defaultValue="rules" className="gap-4">
        <TabsList aria-label="Policy details">
          <TabsTrigger value="rules">
            <SlidersHorizontal className="hidden sm:block" /> Rules
          </TabsTrigger>
          <TabsTrigger value="compatibility">
            <ShieldCheck className="hidden sm:block" /> Compatibility
          </TabsTrigger>
          <TabsTrigger value="about">
            <ListChecks className="hidden sm:block" /> About
          </TabsTrigger>
        </TabsList>
        <TabsContent value="rules">
          <PolicyRulesTable policyId={id} />
        </TabsContent>
        <TabsContent value="compatibility">
          <PolicyCompatibility policyId={id} />
        </TabsContent>
        <TabsContent value="about" className="grid items-start gap-4 lg:grid-cols-2">
          <PolicyInZap policy={policy} />
          <PolicyOrigin policy={policy} />
        </TabsContent>
      </Tabs>
    </DetailPage>
  )
}

function Figures({ policy }: { policy: ZapPolicy }) {
  const [rules] = useZapPolicyRuleSets([policy.id])
  const compatibility = useZapPolicyCompatibility(policy.id)
  const serious =
    rules.data && (byRisk(rules.data).find(({ risk }) => risk === "HIGH")?.rules ?? [])
  const total = policy.enabledRules + policy.disabledRules
  return (
    <KpiRow>
      <Kpi
        title="Rules on"
        value={policy.enabledRules}
        description={`Of ${total} active rules`}
        icon={Zap}
      />
      <Kpi
        title="High risk on"
        value={serious?.filter(({ enabled }) => enabled).length}
        loading={rules.isPending}
        description={serious ? `Of ${serious.length} in ZAP` : "The most serious ones"}
        icon={ShieldAlert}
      />
      <Kpi
        title="Rules off"
        value={policy.disabledRules}
        description="Never tried"
        icon={CircleOff}
      />
      <Kpi
        title="Missing"
        value={policy.missingRules}
        description="Rules that ZAP lacks"
        icon={Unplug}
        tone="warning"
      />
      <Kpi
        title="Blocked"
        value={compatibility.data?.unmetDependencies.length}
        loading={compatibility.isPending}
        description="They need another rule"
        icon={Link2Off}
        tone="warning"
      />
      <Kpi
        title="New in ZAP"
        value={compatibility.data?.unlistedRules.length}
        loading={compatibility.isPending}
        description="Added since it was read"
        icon={CirclePlus}
        tone="warning"
      />
    </KpiRow>
  )
}
