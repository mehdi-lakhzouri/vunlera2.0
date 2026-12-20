"use client";

import * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  AlertCircle,
  Ban,
  Check,
  CircleDashed,
  Hourglass,
  PauseCircle,
} from "lucide-react";
import type { ScanExecution, ScanExecutionStatus, ScanLog } from "@/lib/scanning/types";
import {
  formatScanStatusLabel,
  RUNNING_SCAN_STATUSES,
  SCAN_STATUS_OPTIONS,
  TERMINAL_SCAN_STATUSES,
} from "@/lib/scans/status";
import { cn } from "@/lib/utils";
import { animations } from "@/lib/ui/animations";
import { formatDate, formatDuration } from "./scan-risk-meta";

// ─── Pipeline stages (grouping of the backend status enum) ───────────────────

interface StageDef {
  key: string;
  label: string;
  statuses: ScanExecutionStatus[];
}

const PREPARE: ScanExecutionStatus[] = [
  "PREPARING",
  "VALIDATING_SCOPE",
  "GENERATING_ZAP_PLAN",
  "CONFIGURING_ZAP_CONTEXT",
];

const AUTHENTICATION: ScanExecutionStatus[] = [
  "CONFIGURING_AUTHENTICATION",
  "VERIFYING_AUTHENTICATION",
];

const DISCOVERY: ScanExecutionStatus[] = [
  "CONFIGURING_SPIDER",
  "RUNNING_SPIDER",
  "COLLECTING_SPIDER_RESULTS",
  "CONFIGURING_AJAX_SPIDER",
  "RUNNING_AJAX_SPIDER",
  "COLLECTING_AJAX_SPIDER_RESULTS",
  "CONFIGURING_CLIENT_SPIDER",
  "RUNNING_CLIENT_SPIDER",
  "COLLECTING_CLIENT_SPIDER_RESULTS",
];

const ACTIVE: ScanExecutionStatus[] = [
  "CONFIGURING_ACTIVE_SCAN",
  "RUNNING_ACTIVE_SCAN",
  "PAUSING_ACTIVE_SCAN",
  "PAUSED_ACTIVE_SCAN",
  "RESUMING_ACTIVE_SCAN",
];

const IMPORTING: ScanExecutionStatus[] = [
  "IMPORTING_ALERTS",
  "NORMALIZING_FINDINGS",
];

/**
 * Stage list for one execution. Active executions replay a frozen candidate
 * set and perform no discovery / passive wait of their own, so those stages
 * are omitted rather than shown as (misleadingly) completed.
 */
function stagesFor(scan: ScanExecution): StageDef[] {
  const isActive = Boolean(scan.activeScan);
  const stages: StageDef[] = [
    { key: "queued", label: "Queued", statuses: ["QUEUED"] },
    { key: "prepare", label: "Prepare", statuses: PREPARE },
  ];
  if (scan.authenticatedScan?.profileAttached) {
    stages.push({
      key: "authentication",
      label: "Authentication",
      statuses: AUTHENTICATION,
    });
  }
  if (!isActive) {
    stages.push({
      key: "discovery",
      label: scan.authenticatedScan?.authProven
        ? "Authenticated discovery"
        : "Discovery",
      statuses: DISCOVERY,
    });
    stages.push({
      key: "passive",
      label: "Passive analysis",
      statuses: ["CONFIGURING_PASSIVE_SCAN", "WAITING_PASSIVE_SCAN"],
    });
  } else {
    stages.push({ key: "active", label: "Active scan", statuses: ACTIVE });
  }
  stages.push({ key: "import", label: "Import findings", statuses: IMPORTING });
  return stages;
}

type StageState = "done" | "current" | "pending" | "unknown";

/**
 * Stage states derived from the pipeline position of the current status. For
 * failed/cancelled/timed-out runs the last phase observed in the execution
 * logs (a real backend event) marks how far the run actually got; without
 * logs the progress is reported as unknown rather than invented.
 */
function stageStates(
  scan: ScanExecution,
  lastLogPhase: ScanExecutionStatus | null,
): { stages: StageDef[]; states: StageState[] } {
  const stages = stagesFor(scan);
  const statusIndex = (status: ScanExecutionStatus) =>
    SCAN_STATUS_OPTIONS.indexOf(status);

  const terminal = TERMINAL_SCAN_STATUSES.has(scan.status);
  const completed = scan.status === "COMPLETED";
  const reference = terminal
    ? completed
      ? null // everything done
      : lastLogPhase
    : scan.status;

  const states = stages.map<StageState>((stage) => {
    if (completed) return "done";
    if (reference === null) return "unknown";
    if (stage.statuses.includes(reference)) return terminal ? "done" : "current";
    const stageMax = Math.max(...stage.statuses.map(statusIndex));
    return statusIndex(reference) > stageMax ? "done" : "pending";
  });

  return { stages, states };
}

// ─── Live elapsed duration ───────────────────────────────────────────────────

function useElapsed(scan: ScanExecution): string {
  const running = RUNNING_SCAN_STATUSES.has(scan.status);
  const [now, setNow] = React.useState(() => Date.now());

  React.useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  const start = scan.startedAt ?? scan.queuedAt;
  if (!start) return "—";
  const end = scan.finishedAt ? new Date(scan.finishedAt).getTime() : now;
  return formatDuration(end - new Date(start).getTime());
}

const STAGE_ICON: Record<StageState, React.ReactNode> = {
  done: <Check className="size-3" aria-hidden="true" />,
  current: <Hourglass className="size-3" aria-hidden="true" />,
  pending: <CircleDashed className="size-3" aria-hidden="true" />,
  unknown: <CircleDashed className="size-3" aria-hidden="true" />,
};

const STAGE_CLASS: Record<StageState, string> = {
  done: "border-green-500/30 bg-green-500/10 text-green-600 dark:text-green-400",
  current: "border-primary/40 bg-primary/10 text-primary font-medium",
  pending: "border-border bg-muted/30 text-muted-foreground",
  unknown: "border-dashed border-border bg-transparent text-muted-foreground/70",
};

const STAGE_STATE_LABEL: Record<StageState, string> = {
  done: "completed",
  current: "in progress",
  pending: "pending",
  unknown: "not reported",
};

/**
 * Operational status hero: current phase, live progress, pipeline position,
 * lifecycle timestamps and every blocking condition (failure, cancellation,
 * timeout, pause) surfaced as an explicit alert.
 */
export function ScanStatusOverview({
  scan,
  logs,
}: {
  scan: ScanExecution;
  logs: ScanLog[];
}) {
  const elapsed = useElapsed(scan);
  const lastLogPhase = React.useMemo(() => {
    for (let i = logs.length - 1; i >= 0; i -= 1) {
      const phase = logs[i]?.phase;
      if (phase) return phase;
    }
    return null;
  }, [logs]);

  const { stages, states } = stageStates(scan, lastLogPhase);
  const isTerminal = TERMINAL_SCAN_STATUSES.has(scan.status);

  return (
    <section aria-label="Scan execution status" className="space-y-3">
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold">
                {scan.currentPhase ?? formatScanStatusLabel(scan.status)}
              </p>
              {scan.statusMessage && (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  {scan.statusMessage}
                </p>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              <span
                className="font-semibold tabular-nums text-foreground"
                aria-label={`Progress ${scan.progress} percent`}
              >
                {scan.progress}%
              </span>{" "}
              · {isTerminal ? "ran for" : "elapsed"}{" "}
              <span className="tabular-nums">{elapsed}</span>
            </p>
          </div>

          <Progress
            value={scan.progress}
            aria-label="Scan progress"
            className={animations.progressTransition}
          />

          <ol className="flex flex-wrap items-center gap-1.5" aria-label="Scan pipeline">
            {stages.map((stage, index) => (
              <li key={stage.key} className="flex items-center gap-1.5">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-2xl border px-2.5 py-1 text-xs",
                        STAGE_CLASS[states[index]],
                      )}
                    >
                      {STAGE_ICON[states[index]]}
                      {stage.label}
                      <span className="sr-only">
                        {" "}
                        — {STAGE_STATE_LABEL[states[index]]}
                      </span>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {stage.label}: {STAGE_STATE_LABEL[states[index]]}
                  </TooltipContent>
                </Tooltip>
                {index < stages.length - 1 && (
                  <span
                    className="h-px w-3 shrink-0 bg-border"
                    aria-hidden="true"
                  />
                )}
              </li>
            ))}
          </ol>

          <Separator />

          <dl className="grid gap-x-6 gap-y-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
            <TimestampItem label="Queued" value={formatDate(scan.queuedAt)} />
            <TimestampItem label="Started" value={formatDate(scan.startedAt)} />
            <TimestampItem label="Finished" value={formatDate(scan.finishedAt)} />
            <TimestampItem label="Last update" value={formatDate(scan.updatedAt)} />
          </dl>
        </CardContent>
      </Card>

      {scan.errorMessage && (
        <Alert
          className={cn("border-destructive/40", animations.alertEnter)}
          role="alert"
        >
          <AlertCircle className="size-4" />
          <AlertTitle>{scan.errorCode ?? "Scan failed"}</AlertTitle>
          <AlertDescription>{scan.errorMessage}</AlertDescription>
        </Alert>
      )}

      {scan.cancelRequestedAt && !isTerminal && (
        <Alert className={cn("border-amber-500/40", animations.alertEnter)}>
          <Ban className="size-4" />
          <AlertTitle>Cancellation requested</AlertTitle>
          <AlertDescription>
            Requested {formatDate(scan.cancelRequestedAt)} — the worker stops at
            the next safe checkpoint.
          </AlertDescription>
        </Alert>
      )}

      {scan.status === "PAUSED_ACTIVE_SCAN" && (
        <Alert className={cn("border-amber-500/40", animations.alertEnter)}>
          <PauseCircle className="size-4" />
          <AlertTitle>Active scan paused</AlertTitle>
          <AlertDescription>
            The frozen candidate set is on hold. Resume from the Active Scan
            panel — a worker or ZAP daemon restart cannot be resumed.
          </AlertDescription>
        </Alert>
      )}

      {scan.status === "TIMEOUT" && !scan.errorMessage && (
        <Alert className={cn("border-yellow-500/40", animations.alertEnter)}>
          <AlertCircle className="size-4" />
          <AlertTitle>Timed out</AlertTitle>
          <AlertDescription>
            The execution exceeded its maximum duration and was stopped by the
            backend.
          </AlertDescription>
        </Alert>
      )}
    </section>
  );
}

function TimestampItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2 sm:block">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium sm:mt-0.5">{value}</dd>
    </div>
  );
}
