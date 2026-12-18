import type { FindingRisk } from "@/lib/api/types";

export const RISK_ORDER: FindingRisk[] = ["CRITICAL", "HIGH", "MEDIUM", "LOW", "INFO"];

export const RISK_CLASS: Record<FindingRisk, string> = {
  CRITICAL: "border-red-500/30 bg-red-500/10 text-red-600",
  HIGH: "border-orange-500/30 bg-orange-500/10 text-orange-600",
  MEDIUM: "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
  LOW: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  INFO: "bg-muted text-muted-foreground",
};

export const RISK_CHART_COLORS: Record<FindingRisk, string> = {
  CRITICAL: "oklch(0.577 0.245 27.325)",
  HIGH: "oklch(0.7 0.2 40)",
  MEDIUM: "oklch(0.8 0.2 80)",
  LOW: "oklch(0.6 0.15 220)",
  INFO: "oklch(0.6 0 0)",
};

export function computeRiskSummary(
  findings: { risk: FindingRisk }[],
): Record<FindingRisk, number> {
  return findings.reduce<Record<FindingRisk, number>>(
    (acc, finding) => {
      acc[finding.risk] += 1;
      return acc;
    },
    { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
  );
}

export function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

/** Compact duration ("2h 14m", "3m 12s", "45s") from a millisecond delta. */
export function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

/**
 * Server-side risk summary when the backend has populated it, otherwise a
 * client-side count over the loaded findings. The server value is authoritative
 * because the findings list is capped at 100 rows.
 */
export function resolveRiskSummary(
  serverSummary: unknown,
  findings: { risk: FindingRisk }[],
): Record<FindingRisk, number> {
  if (serverSummary && typeof serverSummary === "object") {
    const record = serverSummary as Record<string, unknown>;
    const hasCounts = RISK_ORDER.some(
      (risk) => typeof record[risk] === "number",
    );
    if (hasCounts) {
      return RISK_ORDER.reduce<Record<FindingRisk, number>>(
        (acc, risk) => {
          acc[risk] = typeof record[risk] === "number" ? (record[risk] as number) : 0;
          return acc;
        },
        { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
      );
    }
  }
  return computeRiskSummary(findings);
}
