import { Repeat, Sparkles, type LucideIcon } from "lucide-react"

import type {
  AnalysisState,
  EvidenceAvailability,
  FindingItem,
  FindingTracking,
  FindingVerdict,
  ScanAlertConfidence,
  ZapRisk,
} from "@/lib/api/models"
import { FINDINGS_PAGE } from "@/lib/navigation"

/* What the words of the API mean. None of them says that a finding is true. */

export const SEVERITIES: ZapRisk[] = ["HIGH", "MEDIUM", "LOW", "INFORMATIONAL"]

export const CONFIDENCES: ScanAlertConfidence[] = [
  "CONFIRMED",
  "HIGH",
  "MEDIUM",
  "LOW",
  "FALSE_POSITIVE",
]

export const TRACKINGS: Record<
  FindingTracking,
  { label: string; icon: LucideIcon; hint: string }
> = {
  NEW: { label: "New", icon: Sparkles, hint: "One scan saw it." },
  RECURRING: { label: "Recurring", icon: Repeat, hint: "Several scans saw it." },
}
export const TRACKING_VALUES = Object.keys(TRACKINGS) as FindingTracking[]

export const EVIDENCE: Record<EvidenceAvailability, { label: string; hint: string }> = {
  COMPLETE: {
    label: "Complete",
    hint: "The request and the answer of at least one alert were kept.",
  },
  PARTIAL: {
    label: "Partial",
    hint: "Only what ZAP wrote was kept, not the request nor the answer.",
  },
  NONE: {
    label: "None",
    hint: "ZAP left nothing to show. That does not make it a false positive.",
  },
}
export const EVIDENCE_VALUES = Object.keys(EVIDENCE) as EvidenceAvailability[]

/** Of the agent or of a person, never of ZAP. */
export const VERDICT_VALUES: FindingVerdict[] = [
  "TRUE_POSITIVE",
  "FALSE_POSITIVE",
  "INCONCLUSIVE",
]

export const ANALYSIS_STATES: Record<AnalysisState, string> = {
  NOT_ANALYSED: "Not analysed",
  IN_PROGRESS: "Analysing",
  WAITING_FOR_REVIEW: "Waits for a person",
  ANALYSED: "Analysed",
  FAILED: "Analysis failed",
  NOT_SUPPORTED: "Not supported",
}
export const ANALYSIS_STATE_VALUES = Object.keys(ANALYSIS_STATES) as AnalysisState[]

export const findingHref = ({ id }: Pick<FindingItem, "id">) =>
  `${FINDINGS_PAGE.href}/${id}`

/** The evidence of a finding, or of one of its occurrences. */
export const evidenceHref = (finding: Pick<FindingItem, "id">, alertId?: string) =>
  `${findingHref(finding)}?tab=evidence${alertId ? `&alert=${alertId}` : ""}`

/** What the AI proposes about a finding, and where a person decides. */
export const analysisHref = (finding: Pick<FindingItem, "id">) =>
  `${findingHref(finding)}?tab=analysis`

/** The list, narrowed to one place. A target is only reached through its project. */
export const findingsHref = (place: {
  project: string
  target?: string
  scan?: string
}) => `${FINDINGS_PAGE.href}?${new URLSearchParams(place)}`

/** "1 alert", "12 alerts" */
export const count = (value: number, one: string, many = `${one}s`) =>
  `${value.toLocaleString("en-GB")} ${value === 1 ? one : many}`
