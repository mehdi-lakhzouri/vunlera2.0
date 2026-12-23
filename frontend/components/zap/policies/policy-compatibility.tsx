"use client"

import { Info } from "lucide-react"

import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import { LIMITS, STATUSES } from "@/components/zap/policies/policy-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapPolicyCompatibility } from "@/lib/api/models"
import { useZapPolicyCompatibility } from "@/lib/api/zap-policies"
import { cn, formatDateTime } from "@/lib/utils"

const STALE_REASONS: Record<
  ZapPolicyCompatibility["staleReasons"][number],
  string
> = {
  INSTANCE_CHANGED: "Vunlera is now connected to another ZAP.",
  VERSION_CHANGED: "ZAP was updated to another version.",
  ADD_ONS_CHANGED: "Add-ons were installed, updated or removed.",
  RULES_CHANGED: "ZAP has rules that it did not have before.",
}

const MISSING_REASONS: Record<
  ZapPolicyCompatibility["missingRules"][number]["reason"],
  string
> = {
  NOT_IN_CATALOG: "Not in the catalog of rules. Synchronize the rules.",
  UNAVAILABLE: "ZAP no longer has it.",
}

/** Whether the policy is current, and whether its rules can run. */
export function PolicyCompatibility({ policyId }: { policyId: string }) {
  const { data, error, refetch } = useZapPolicyCompatibility(policyId)
  if (!data) {
    return error ? (
      <LoadError error={error} onRetry={() => void refetch()} />
    ) : (
      <Skeleton
        className="h-48 rounded-3xl"
        aria-busy="true"
        aria-label="Loading compatibility"
      />
    )
  }

  const { icon: Icon, title, text, tone } = STATUSES[data.status]
  const { missingRules, unmetDependencies, unlistedRules, staleReasons } = data
  return (
    <div className="space-y-4">
      <Alert className={tone}>
        <Icon />
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>
          <p>{text}</p>
          {staleReasons.length > 0 ? (
            <ul className="mt-2 list-disc space-y-1 pl-4">
              {staleReasons.map((reason) => (
                <li key={reason}>{STALE_REASONS[reason]}</li>
              ))}
            </ul>
          ) : null}
        </AlertDescription>
      </Alert>

      {missingRules.length > 0 ? (
        <DetailSection
          title="Rules that are missing"
          description="Only those that the policy turns on are a problem."
        >
          {missingRules.map(({ pluginId, enabled, reason }) => (
            <DetailField
              key={pluginId}
              label={`Rule ${pluginId}, ${enabled ? "on" : "off"}`}
              wide
            >
              <span className={cn(!enabled && "text-muted-foreground")}>
                {MISSING_REASONS[reason]}
              </span>
            </DetailField>
          ))}
        </DetailSection>
      ) : null}

      {unmetDependencies.length > 0 ? (
        <DetailSection
          title="Rules that need another one"
          description="They run after a rule that ZAP does not have. ZAP does not say which."
        >
          {unmetDependencies.map(({ pluginId, dependencies }) => (
            <DetailField key={pluginId} label={`Rule ${pluginId}`} wide>
              {dependencies.length > 0
                ? `Also needs ${dependencies.join(", ")}, which ZAP knows`
                : "Its dependency is unknown"}
            </DetailField>
          ))}
        </DetailSection>
      ) : null}

      {unlistedRules.length > 0 ? (
        <DetailSection
          title="New rules in ZAP"
          description="Installed after this policy was read. Synchronize the policies to know how it sets them."
        >
          <DetailField label="Rule IDs" mono wide>
            {unlistedRules.join(", ")}
          </DetailField>
        </DetailSection>
      ) : null}

      <DetailSection title="Based on">
        <DetailField label="Policies read">
          {data.policiesSyncedAt
            ? formatDateTime(data.policiesSyncedAt)
            : "Never with this ZAP"}
        </DetailField>
        <DetailField label="Rules read">
          {data.rulesSyncedAt
            ? formatDateTime(data.rulesSyncedAt)
            : "Never with this ZAP"}
        </DetailField>
        <DetailField label="ZAP version" wide>
          {data.zapVersion}
        </DetailField>
      </DetailSection>

      <Alert>
        <Info />
        <AlertTitle>{LIMITS.compatibility.title}</AlertTitle>
        <AlertDescription>
          <p>{LIMITS.compatibility.text}</p>
          <p>
            A change in ZAP is noticed at the next connection check or
            synchronization of the rules, not at once.
          </p>
        </AlertDescription>
      </Alert>
    </div>
  )
}
