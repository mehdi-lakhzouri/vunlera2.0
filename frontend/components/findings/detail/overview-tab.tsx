import Link from "next/link"

import { count, EVIDENCE, TRACKINGS } from "@/components/findings/finding-meta"
import { GuidancePanel } from "@/components/knowledge/guidance-panel"
import { ConfidenceBadge, EvidenceBadge, ReviewStateBadge, ZapRiskBadge } from "@/components/shared/badges"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { Panel } from "@/components/shared/panel"
import { targetHref } from "@/components/targets/use-target-actions"
import { Skeleton } from "@/components/ui/skeleton"
import { CweLink, ExternalLink, Prose } from "@/components/zap/rules/rule-details"
import { riskLevel } from "@/components/zap/zap-meta"
import { useFindingEvidence } from "@/lib/api/findings"
import type { Finding } from "@/lib/api/models"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import { formatDateTime } from "@/lib/utils"

export const OverviewTab = ({ finding }: { finding: Finding }) => (
  <div className="grid items-start gap-5 lg:grid-cols-3">
    <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
      <Panel title="What it is" description="The weakness, as ZAP describes it.">
        <Prose none="The rules catalog has no description of this alert.">
          {finding.description}
        </Prose>
      </Panel>
      <Panel title="How to fix it" description="What ZAP advises to the developers.">
        <Prose none="The rules catalog has no advice for this alert.">
          {finding.remediation}
        </Prose>
      </Panel>
      <GuidancePanel findingId={finding.id} />
      <Where finding={finding} />
      {finding.referenceUrls.length > 0 ? (
        <Panel title="Read more" description="The sources that ZAP refers to.">
          <ul className="flex flex-col gap-2">
            {finding.referenceUrls.map((url) => (
              <li key={url}>
                <ExternalLink href={url}>{url}</ExternalLink>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
    <div className="flex min-w-0 flex-col gap-5">
      <Judgement finding={finding} />
      <Seen finding={finding} />
      <Classification finding={finding} />
    </div>
  </div>
)

/** Who says what: a scanner and a person are never mixed. */
const Judgement = ({ finding }: { finding: Finding }) => (
  <DetailSection
    title="Who says what"
    description="ZAP rates what it observed, and the AI only proposes. A person decides."
  >
    <DetailField label="ZAP severity" wide>
      <ZapRiskBadge value={finding.severity} />
      <Note>{riskLevel(finding.severity).meaning}</Note>
    </DetailField>
    <DetailField label="ZAP confidence" wide>
      <ConfidenceBadge value={finding.confidence} />
      <Note>How sure ZAP is of what it saw. It is not a verdict.</Note>
    </DetailField>
    <DetailField label="Human review" wide>
      <ReviewStateBadge value={finding.reviewState} />
      <Note>
        {finding.reviewState === "UNREVIEWED"
          ? "Nobody has said yet whether it is true."
          : "A person decided it. The AI analysis tab says who, and why."}
      </Note>
    </DetailField>
  </DetailSection>
)

const Where = ({ finding }: { finding: Finding }) => (
  <DetailSection title="Where">
    <DetailField label="Project">
      <TextLink href={`/projects/${finding.projectId}`}>{finding.projectName}</TextLink>
    </DetailField>
    <DetailField label="Target">
      <TextLink href={targetHref({ projectId: finding.projectId, id: finding.targetId })}>
        {finding.targetName}
      </TextLink>
    </DetailField>
    <DetailField label={finding.siteWide ? "The whole site" : "Page"} wide mono>
      {finding.method ? `${finding.method} ` : null}
      {finding.url}
    </DetailField>
    {finding.param ? (
      <DetailField label="Parameter" wide mono>
        {finding.param}
      </DetailField>
    ) : null}
  </DetailSection>
)

function Seen({ finding }: { finding: Finding }) {
  return (
    <DetailSection title="Seen" description="Not seen again does not mean fixed.">
      <DetailField label="First seen">{formatDateTime(finding.firstSeenAt)}</DetailField>
      <DetailField label="Last seen">{formatDateTime(finding.lastSeenAt)}</DetailField>
      <DetailField label="Occurrences">
        {count(finding.occurrenceCount, "alert")}
        <Note>On {count(finding.resourceCount, "address", "addresses")}</Note>
      </DetailField>
      <DetailField label={TRACKINGS[finding.tracking].label}>
        {count(finding.scanCount, "scan")}
        <Note>{TRACKINGS[finding.tracking].hint}</Note>
      </DetailField>
      <DetailField label="Evidence" wide>
        <EvidenceState id={finding.id} />
      </DetailField>
    </DetailSection>
  )
}

/** The most complete comes first: it says it for the whole finding. */
function EvidenceState({ id }: { id: string }) {
  const { data, error } = useFindingEvidence(id, { page: 1, limit: 5 })
  if (error && !data) return "Not loaded"
  if (!data) return <Skeleton className="h-5 w-32" />
  const best = data.data[0]?.completeness ?? "NONE"
  return (
    <>
      <EvidenceBadge value={best} />
      <Note>{EVIDENCE[best].hint}</Note>
    </>
  )
}

const Classification = ({ finding }: { finding: Finding }) => (
  <DetailSection title="Classification">
    <DetailField label="CWE, a catalog of weaknesses">
      <CweLink id={finding.cweId} />
    </DetailField>
    <DetailField label="WASC, a catalog of threats">
      {finding.wascId ? `WASC-${finding.wascId}` : null}
    </DetailField>
    <DetailField label="ZAP rule" wide>
      <TextLink
        href={`${tabHref(ZAP_PAGE, "rules")}&search=${encodeURIComponent(finding.alertRef)}`}
      >
        {finding.alertRef}
      </TextLink>
    </DetailField>
  </DetailSection>
)

const Note = ({ children }: { children: React.ReactNode }) => (
  <span className="mt-1 block text-xs font-normal text-muted-foreground">{children}</span>
)

const TextLink = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link
    href={href}
    className="rounded-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
  >
    {children}
  </Link>
)
