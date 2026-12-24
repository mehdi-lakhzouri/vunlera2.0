import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import { RiskCoverage } from "@/components/zap/policies/coverage"
import { LIMITS, PolicySource } from "@/components/zap/policies/policy-meta"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapPolicy } from "@/lib/api/models"
import { useZapPolicyRuleSets } from "@/lib/api/zap-policies"
import { formatDateTime } from "@/lib/utils"

/* The parts of a policy, for its panel and for its page. */

export const policyHref = (id: string) => `/zap/policies/${id}`

export const describePolicy = ({ description }: Pick<ZapPolicy, "description">) =>
  description ?? "ZAP publishes no description of this policy."

export function PolicyCoverage({ policyId }: { policyId: string }) {
  const [{ data, error, refetch }] = useZapPolicyRuleSets([policyId])
  if (data) return data.length > 0 ? <RiskCoverage rules={data} /> : null
  return error ? (
    <LoadError error={error} onRetry={() => void refetch()} />
  ) : (
    <Skeleton
      className="h-64 rounded-3xl"
      aria-busy="true"
      aria-label="Loading the rules"
    />
  )
}

export const PolicyOrigin = ({ policy }: { policy: ZapPolicy }) => (
  <DetailSection title="Origin" description={LIMITS.source.text}>
    <DetailField label="Deduced from its name" wide>
      <PolicySource policy={policy} />
    </DetailField>
  </DetailSection>
)

export const PolicyInZap = ({ policy }: { policy: ZapPolicy }) => (
  <DetailSection title="In ZAP">
    <DetailField label="ZAP version">{policy.zapVersion}</DetailField>
    <DetailField label="Last read">{formatDateTime(policy.lastSyncedAt)}</DetailField>
    <DetailField label="First seen">{formatDateTime(policy.createdAt)}</DetailField>
    <DetailField label="Last change">{formatDateTime(policy.updatedAt)}</DetailField>
    {policy.unavailableAt ? (
      <DetailField label="Unavailable since" wide>
        {formatDateTime(policy.unavailableAt)}
      </DetailField>
    ) : null}
    <DetailField label="Fingerprint of its configuration" mono wide>
      {policy.configurationHash}
    </DetailField>
  </DetailSection>
)
