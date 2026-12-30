"use client"

import { Bug, FileSearch, Gauge, ListTree, SearchX, Sparkles } from "lucide-react"

import { AnalysisTab } from "@/components/findings/analysis/analysis-tab"
import { EvidenceTab } from "@/components/findings/detail/evidence-tab"
import { OccurrencesTab } from "@/components/findings/detail/occurrences-tab"
import { OverviewTab } from "@/components/findings/detail/overview-tab"
import { TrackingBadge } from "@/components/findings/finding-cells"
import { findingHref } from "@/components/findings/finding-meta"
import {
  ConfidenceBadge,
  ReviewStateBadge,
  ZapRiskBadge,
} from "@/components/shared/badges"
import { DetailPage, DetailPageFallback } from "@/components/shared/detail-page"
import { PageTabs } from "@/components/shared/page-tabs"
import { DocumentationButton } from "@/components/zap/rules/rule-details"
import { isApiError } from "@/lib/api/errors"
import { useFinding } from "@/lib/api/findings"
import type { Finding } from "@/lib/api/models"
import { FINDINGS_PAGE, type NavItem } from "@/lib/navigation"

const BACK = { href: FINDINGS_PAGE.href, label: "Findings" }

/** What ZAP observed once or many times, and what was kept to check it. */
export function FindingPage({ id }: { id: string }) {
  const { data: finding, error, refetch } = useFinding(id)
  // A refresh that is refused means that the access was withdrawn.
  const refused = isApiError(error) && [403, 404].includes(error.status)
  if (!finding || refused) {
    return (
      <DetailPageFallback
        error={error}
        onRetry={() => void refetch()}
        back={BACK}
        missing={{
          icon: SearchX,
          title: "Finding not found",
          description: "It was removed, or you are not a member of its project.",
        }}
      />
    )
  }

  const page = pageOf(finding)
  return (
    <DetailPage
      back={BACK}
      icon={Bug}
      title={finding.title}
      description={`${finding.projectName} / ${finding.targetName}`}
      badges={
        <>
          <Labelled label="ZAP severity">
            <ZapRiskBadge value={finding.severity} />
          </Labelled>
          <Labelled label="ZAP confidence">
            <ConfidenceBadge value={finding.confidence} />
          </Labelled>
          <Labelled label="Human review">
            <ReviewStateBadge value={finding.reviewState} />
          </Labelled>
          <TrackingBadge value={finding.tracking} />
        </>
      }
      actions={<DocumentationButton href={finding.documentationUrl} />}
    >
      <PageTabs
        page={page}
        counts={{ occurrences: finding.occurrenceCount }}
        panels={{
          overview: <OverviewTab finding={finding} />,
          occurrences: <OccurrencesTab finding={finding} />,
          evidence: <EvidenceTab finding={finding} page={page} />,
          analysis: <AnalysisTab finding={finding} />,
        }}
      />
    </DetailPage>
  )
}

/** "High" alone could be any of them. */
const Labelled = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <span className="mr-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
    {label} {children}
  </span>
)

const pageOf = (finding: Finding): NavItem => ({
  href: findingHref(finding),
  label: "Finding",
  icon: Bug,
  tabs: [
    { id: "overview", label: "Overview", icon: Gauge },
    { id: "occurrences", label: "Occurrences", icon: ListTree },
    { id: "evidence", label: "Evidence", icon: FileSearch },
    { id: "analysis", label: "AI analysis", icon: Sparkles },
  ],
})
