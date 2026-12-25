import type { FindingRisk } from "@/lib/scanning/types"

/**
 * What the dashboard needs from the findings: ZAP alerts that someone has reviewed.
 * No API gives them yet. The page passes null, and each part then says so instead of
 * showing a zero.
 */
export interface FindingStats {
  criticalFindings: number
  findingsToReview: number
  riskTrend: ({ month: string } & Record<FindingRisk, number>)[]
  findingsBySeverity: Record<FindingRisk, number>
  pendingApprovals: {
    id: string
    target: string
    policy: string
    riskLevel: string
    candidates: number
    requestedAt: string
  }[]
  coverage: {
    percentage: number
    scannedTargets30d: number
    activeTargets: number
    totalTargets: number
    healthyTargets: number
  }
  /** The worst open finding of each project, by its id. */
  projectRisks: Record<string, FindingRisk>
}

/** The worst first. */
export const RISKS = [
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
  "INFO",
] as const satisfies readonly FindingRisk[]
