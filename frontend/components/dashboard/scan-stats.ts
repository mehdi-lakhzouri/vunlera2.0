import type { FindingRisk, ScanExecutionStatus } from "@/lib/scanning/types"

/**
 * What the dashboard needs from the scans. No API gives it yet: the page passes
 * null, and each part then says so instead of showing a zero.
 */
export interface ScanStats {
  runningScans: number
  criticalFindings: number
  findingsToReview: number
  completedScans30d: number
  riskTrend: ({ month: string } & Record<FindingRisk, number>)[]
  findingsBySeverity: Record<FindingRisk, number>
  outcomes: {
    completed: number
    failed: number
    cancelled: number
    successRate: number
  }
  recentScans: {
    id: string
    project: string
    target: string
    profile: string
    status: ScanExecutionStatus
    progress: number
    findings: number
    startedAt: string
  }[]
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

export const NOT_KNOWN = "—"
