"use client"

import { PageHeader } from "@/components/shared/page-header"
import { PageTabs } from "@/components/shared/page-tabs"
import { AddOnsPanel } from "@/components/zap/add-ons-panel"
import { CapabilitiesCatalog } from "@/components/zap/capabilities/capabilities-catalog"
import { PoliciesCatalog } from "@/components/zap/policies/policies-catalog"
import { RulesCatalog } from "@/components/zap/rules/rules-catalog"
import { ZapAdmin } from "@/components/zap/zap-admin"
import { ZapOverview } from "@/components/zap/zap-overview"
import { ZapSummary } from "@/components/zap/zap-summary"
import { Badge } from "@/components/ui/badge"
import { useZapSummary } from "@/lib/api/zap"
import { useZapPolicyStats } from "@/lib/api/zap-policies"
import { useZapRuleStats } from "@/lib/api/zap-rules"
import { useSession } from "@/lib/auth/session"
import { ZAP_PAGE } from "@/lib/navigation"
import { cn } from "@/lib/utils"

/** Administrators run the connection; everyone else reads a summary. */
export default function ZapPage() {
  const canManage = useSession().can("zap:manage")
  const summary = useZapSummary()
  const rules = useZapRuleStats()
  const policies = useZapPolicyStats()

  return (
    <div className="dashboard-enter flex flex-col gap-6">
      <PageHeader
        title="OWASP ZAP"
        description={
          canManage
            ? "The scanner that explores and tests the targets."
            : "The scanner that explores and tests the targets. Only an administrator can change it."
        }
      >
        {summary.data ? (
          <Badge variant="outline" className="h-7 px-2.5">
            <span
              aria-hidden="true"
              className={cn(
                "size-1.5 rounded-full",
                summary.data.available ? "bg-green-500" : "bg-muted-foreground",
              )}
            />
            {summary.data.available ? "Available" : "Unavailable"}
            {summary.data.version ? (
              <span className="font-mono text-muted-foreground">
                {summary.data.version}
              </span>
            ) : null}
          </Badge>
        ) : null}
      </PageHeader>
      <PageTabs
        page={ZAP_PAGE}
        counts={{
          rules: rules.data?.available,
          policies: policies.data?.total,
        }}
        panels={{
          overview: canManage ? (
            <ZapOverview>
              <ZapAdmin />
            </ZapOverview>
          ) : (
            <>
              <ZapSummary />
              <ZapOverview />
            </>
          ),
          rules: <RulesCatalog />,
          policies: <PoliciesCatalog />,
          capabilities: <CapabilitiesCatalog />,
          "add-ons": <AddOnsPanel />,
        }}
      />
    </div>
  )
}
