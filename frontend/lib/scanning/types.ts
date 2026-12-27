/** What the reports, and the figures of the dashboard, show. No API gives them yet. */

export type FindingRisk = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

export type ReportScope = "FINDING" | "SCAN" | "PROJECT";

export type ReportStatus =
  | "QUEUED"
  | "ASSEMBLING"
  | "EXPLAINING"
  | "RENDERING"
  | "READY"
  | "FAILED"
  /** Artifacts swept by retention. The record of the export survives. */
  | "EXPIRED";

export type ReportFormat = "PDF" | "DOCX";

/** Statuses at which polling should stop. */
export const TERMINAL_REPORT_STATUSES: readonly ReportStatus[] = [
  "READY",
  "FAILED",
  "EXPIRED",
];

interface ReportArtifact {
  id: string;
  format: ReportFormat;
  filename: string;
  byteSize: number;
  contentType: string;
  renderedAt: string;
}

/**
 * What the bounded explanation phase actually did.
 *
 * Surfaced so a user can see WHY a report has fewer explanations than findings,
 * rather than assuming the missing ones had nothing to say.
 */
interface ReportCoverage {
  findingsIncluded: number;
  explanationsReused: number;
  explanationsGenerated: number;
  explanationsSkipped: number;
  skipReasons: Record<string, number>;
}

export interface Report {
  id: string;
  scope: ReportScope;
  title: string;
  status: ReportStatus;
  progress: number;
  currentPhase: string | null;
  statusMessage: string | null;
  errorCode: string | null;
  project: { id: string; name: string };
  scanId: string | null;
  finding: { id: string; title: string } | null;
  options: {
    includeHttpEvidence: boolean;
    includeReasoningTrace: boolean;
    includeAnalystHistory: boolean;
    generateExplanations: boolean;
    explanationBudget: number;
  };
  coverage: ReportCoverage;
  /** Only formats that have finished rendering are listed here. */
  artifacts: ReportArtifact[];
  /** Everything that was asked for, rendered or not. */
  requestedFormats: ReportFormat[];
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  expiresAt: string | null;
}
