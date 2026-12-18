import type { ScanExecutionStatus } from "@/lib/api/types";

export const SCAN_STATUS_OPTIONS: ScanExecutionStatus[] = [
  "QUEUED",
  "PREPARING",
  "VALIDATING_SCOPE",
  "GENERATING_ZAP_PLAN",
  "CONFIGURING_ZAP_CONTEXT",
  "CONFIGURING_AUTHENTICATION",
  "VERIFYING_AUTHENTICATION",
  "CONFIGURING_PASSIVE_SCAN",
  "CONFIGURING_SPIDER",
  "RUNNING_SPIDER",
  "COLLECTING_SPIDER_RESULTS",
  "CONFIGURING_AJAX_SPIDER",
  "RUNNING_AJAX_SPIDER",
  "COLLECTING_AJAX_SPIDER_RESULTS",
  "CONFIGURING_CLIENT_SPIDER",
  "RUNNING_CLIENT_SPIDER",
  "COLLECTING_CLIENT_SPIDER_RESULTS",
  "CONFIGURING_ACTIVE_SCAN",
  "RUNNING_ACTIVE_SCAN",
  "PAUSING_ACTIVE_SCAN",
  "PAUSED_ACTIVE_SCAN",
  "RESUMING_ACTIVE_SCAN",
  "WAITING_PASSIVE_SCAN",
  "IMPORTING_ALERTS",
  "NORMALIZING_FINDINGS",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "TIMEOUT",
];

export const TERMINAL_SCAN_STATUSES = new Set<ScanExecutionStatus>([
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "TIMEOUT",
]);

export const RUNNING_SCAN_STATUSES = new Set<ScanExecutionStatus>(
  SCAN_STATUS_OPTIONS.filter((status) => !TERMINAL_SCAN_STATUSES.has(status)),
);

export const SCAN_STATUS_BADGE_CLASS: Record<ScanExecutionStatus, string> = {
  QUEUED: "bg-muted text-muted-foreground",
  PREPARING: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  VALIDATING_SCOPE: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  GENERATING_ZAP_PLAN: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  CONFIGURING_ZAP_CONTEXT: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  CONFIGURING_AUTHENTICATION:
    "border-indigo-500/30 bg-indigo-500/10 text-indigo-600",
  VERIFYING_AUTHENTICATION:
    "border-indigo-500/30 bg-indigo-500/10 text-indigo-600",
  CONFIGURING_PASSIVE_SCAN: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  CONFIGURING_SPIDER: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  RUNNING_SPIDER: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  COLLECTING_SPIDER_RESULTS:
    "border-blue-500/30 bg-blue-500/10 text-blue-600",
  CONFIGURING_AJAX_SPIDER:
    "border-blue-500/30 bg-blue-500/10 text-blue-600",
  RUNNING_AJAX_SPIDER: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  COLLECTING_AJAX_SPIDER_RESULTS:
    "border-blue-500/30 bg-blue-500/10 text-blue-600",
  CONFIGURING_CLIENT_SPIDER:
    "border-blue-500/30 bg-blue-500/10 text-blue-600",
  RUNNING_CLIENT_SPIDER: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  COLLECTING_CLIENT_SPIDER_RESULTS:
    "border-blue-500/30 bg-blue-500/10 text-blue-600",
  CONFIGURING_ACTIVE_SCAN:
    "border-red-500/30 bg-red-500/10 text-red-600",
  RUNNING_ACTIVE_SCAN: "border-red-500/30 bg-red-500/10 text-red-600",
  PAUSING_ACTIVE_SCAN:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-500",
  PAUSED_ACTIVE_SCAN:
    "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-500",
  RESUMING_ACTIVE_SCAN: "border-red-500/30 bg-red-500/10 text-red-600",
  WAITING_PASSIVE_SCAN: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  IMPORTING_ALERTS: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  NORMALIZING_FINDINGS: "border-blue-500/30 bg-blue-500/10 text-blue-600",
  COMPLETED: "border-green-500/30 bg-green-500/10 text-green-600",
  FAILED: "border-red-500/30 bg-red-500/10 text-red-600",
  CANCELLED: "bg-muted text-muted-foreground",
  TIMEOUT:
    "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
};

export const SCAN_PHASE_LABELS: Record<ScanExecutionStatus, string> = {
  QUEUED: "Queued",
  PREPARING: "Preparing",
  VALIDATING_SCOPE: "Validating scope",
  GENERATING_ZAP_PLAN: "Generating ZAP plan",
  CONFIGURING_ZAP_CONTEXT: "Configuring ZAP context",
  CONFIGURING_AUTHENTICATION: "Configuring authentication",
  VERIFYING_AUTHENTICATION: "Verifying authentication",
  CONFIGURING_PASSIVE_SCAN: "Configuring passive scanner",
  CONFIGURING_SPIDER: "Configuring spider",
  RUNNING_SPIDER: "Running spider",
  COLLECTING_SPIDER_RESULTS: "Collecting spider results",
  CONFIGURING_AJAX_SPIDER: "Configuring browser discovery",
  RUNNING_AJAX_SPIDER: "Running browser discovery",
  COLLECTING_AJAX_SPIDER_RESULTS: "Collecting browser discovery results",
  CONFIGURING_CLIENT_SPIDER: "Configuring client spider",
  RUNNING_CLIENT_SPIDER: "Running client spider",
  COLLECTING_CLIENT_SPIDER_RESULTS: "Collecting client spider results",
  CONFIGURING_ACTIVE_SCAN: "Configuring active scan",
  RUNNING_ACTIVE_SCAN: "Running active scan",
  PAUSING_ACTIVE_SCAN: "Pausing active scan",
  PAUSED_ACTIVE_SCAN: "Active scan paused",
  RESUMING_ACTIVE_SCAN: "Resuming active scan",
  WAITING_PASSIVE_SCAN: "Waiting for passive scan",
  IMPORTING_ALERTS: "Importing alerts",
  NORMALIZING_FINDINGS: "Normalizing findings",
  COMPLETED: "Completed",
  FAILED: "Failed",
  CANCELLED: "Cancelled",
  TIMEOUT: "Timed out",
};

export function formatScanStatusLabel(status: ScanExecutionStatus) {
  return SCAN_PHASE_LABELS[status];
}
