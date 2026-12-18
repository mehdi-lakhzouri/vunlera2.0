import type {
  FindingRisk,
  Scope,
  ScanConfigOverrides,
  ScanExecution,
  ScanExecutionStatus,
  TargetHealthStatus,
} from "@/lib/api/types";
import { ApiError } from "@/lib/api/client";
import {
  PASSIVE_SCAN_PRESETS,
  type PassiveScanMode,
  type PassiveScanPresetId,
  type PassiveScanSpiderConfig,
} from "@/lib/scans/passive-scan-presets";
import { RUNNING_SCAN_STATUSES } from "@/lib/scans/status";

export interface ScanReadinessItem {
  label: string;
  ready: boolean;
  detail: string;
}

export const SCOPE_STATUS_BADGE: Record<string, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  REVIEW: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  ACTIVE: "border-green-500/30 bg-green-500/10 text-green-600",
  ARCHIVED: "bg-muted text-muted-foreground",
};

export const VALIDATION_BADGE: Record<string, string> = {
  PASSED: "border-green-500/30 bg-green-500/10 text-green-600",
  WARNING:
    "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
  FAILED: "border-red-500/30 bg-red-500/10 text-red-600",
};

export const HEALTH_BADGE: Record<TargetHealthStatus, string> = {
  UP: "border-green-500/30 bg-green-500/10 text-green-600",
  DOWN: "border-red-500/30 bg-red-500/10 text-red-600",
  UNKNOWN: "bg-muted text-muted-foreground",
};

export const RISK_CHIP_ORDER: FindingRisk[] = [
  "CRITICAL",
  "HIGH",
  "MEDIUM",
  "LOW",
];

export const RISK_CHIP_CLASS: Record<FindingRisk, string> = {
  CRITICAL: "border-red-500/40 bg-red-500/10 text-red-600",
  HIGH: "border-orange-500/40 bg-orange-500/10 text-orange-600",
  MEDIUM:
    "border-yellow-500/40 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
  LOW: "border-blue-500/40 bg-blue-500/10 text-blue-600",
  INFO: "bg-muted text-muted-foreground",
};

export const MATCH_TYPES = [
  "PREFIX",
  "EXACT_URL",
  "PATH_PREFIX",
  "DOMAIN",
  "SUBDOMAIN",
  "REGEX",
] as const;

export function isScanActive(status: ScanExecutionStatus) {
  return RUNNING_SCAN_STATUSES.has(status);
}

export function riskCount(scan: ScanExecution, risk: FindingRisk) {
  const summary = scan.riskSummary as Partial<Record<FindingRisk, number>>;
  return Number(summary?.[risk] ?? 0);
}

export function errMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export function formatDate(value: string | null) {
  if (!value) return "Never";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export function shortLabel(value: string) {
  return value.replaceAll("_", " ").toLowerCase();
}

export function isPresetMode(
  mode: PassiveScanMode,
): mode is PassiveScanPresetId {
  return mode !== "custom";
}

export function spiderConfigFromOverrides(
  overrides: ScanConfigOverrides | null,
): PassiveScanSpiderConfig {
  const spider = overrides?.spiderConfig;
  const base = PASSIVE_SCAN_PRESETS.balanced.spiderConfig;
  return {
    maxDepth: spider?.maxDepth ?? base.maxDepth,
    maxChildren: spider?.maxChildren ?? base.maxChildren,
    maxDurationMinutes: spider?.maxDurationMinutes ?? base.maxDurationMinutes,
    threadCount: spider?.threadCount ?? base.threadCount,
    maxParseSizeBytes: spider?.maxParseSizeBytes ?? base.maxParseSizeBytes,
  };
}

export function validationProgress(scope: Scope) {
  if (scope.lastValidationStatus === "PASSED") return 100;
  if (scope.lastValidationStatus === "WARNING") return 72;
  if (scope.lastValidationStatus === "FAILED") return 30;
  return 8;
}
