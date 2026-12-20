"use client";

import * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  CircleDot,
  Clock,
  Flag,
  History,
  Play,
} from "lucide-react";
import type { ScanExecution, ScanLog } from "@/lib/scanning/types";
import { formatScanStatusLabel, TERMINAL_SCAN_STATUSES } from "@/lib/scans/status";
import { cn } from "@/lib/utils";
import { formatDate } from "./scan-risk-meta";

interface TimelineEvent {
  key: string;
  at: string;
  title: string;
  description: string | null;
  kind: "lifecycle" | "phase" | "error" | "success" | "failure";
}

/**
 * Chronology assembled only from real backend evidence: lifecycle timestamps
 * on the execution plus the first log entry of each phase (phase-entry events)
 * and every ERROR-level log. Nothing is inferred or predicted.
 */
function buildTimeline(scan: ScanExecution, logs: ScanLog[]): TimelineEvent[] {
  const events: TimelineEvent[] = [];

  events.push({
    key: "queued",
    at: scan.queuedAt,
    title: "Execution queued",
    description: null,
    kind: "lifecycle",
  });

  if (scan.startedAt) {
    events.push({
      key: "started",
      at: scan.startedAt,
      title: "Worker started",
      description: null,
      kind: "lifecycle",
    });
  }

  const chronological = [...logs].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
  const seenPhases = new Set<string>();
  for (const log of chronological) {
    if (log.phase && !seenPhases.has(log.phase)) {
      seenPhases.add(log.phase);
      events.push({
        key: `phase-${log.phase}`,
        at: log.createdAt,
        title: formatScanStatusLabel(log.phase),
        description: log.message,
        kind: "phase",
      });
    } else if (log.level === "ERROR") {
      events.push({
        key: `error-${log.id}`,
        at: log.createdAt,
        title: "Error reported",
        description: log.message,
        kind: "error",
      });
    }
  }

  if (scan.cancelRequestedAt) {
    events.push({
      key: "cancel-requested",
      at: scan.cancelRequestedAt,
      title: "Cancellation requested",
      description: "The worker stops at the next safe checkpoint.",
      kind: "error",
    });
  }

  if (scan.finishedAt && TERMINAL_SCAN_STATUSES.has(scan.status)) {
    events.push({
      key: "finished",
      at: scan.finishedAt,
      title: formatScanStatusLabel(scan.status),
      description: scan.errorMessage ?? scan.statusMessage,
      kind: scan.status === "COMPLETED" ? "success" : "failure",
    });
  }

  return events.sort(
    (a, b) => new Date(a.at).getTime() - new Date(b.at).getTime(),
  );
}

const KIND_ICON: Record<TimelineEvent["kind"], React.ReactNode> = {
  lifecycle: <Play className="size-3.5" aria-hidden="true" />,
  phase: <CircleDot className="size-3.5" aria-hidden="true" />,
  error: <AlertCircle className="size-3.5" aria-hidden="true" />,
  success: <CheckCircle2 className="size-3.5" aria-hidden="true" />,
  failure: <Ban className="size-3.5" aria-hidden="true" />,
};

const KIND_CLASS: Record<TimelineEvent["kind"], string> = {
  lifecycle: "border-border bg-muted text-muted-foreground",
  phase: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  error: "border-destructive/40 bg-destructive/10 text-destructive",
  success:
    "border-green-500/30 bg-green-500/10 text-green-600 dark:text-green-400",
  failure: "border-destructive/40 bg-destructive/10 text-destructive",
};

export function ScanTimeline({
  scan,
  logs,
  logsTruncated,
}: {
  scan: ScanExecution;
  logs: ScanLog[];
  logsTruncated: boolean;
}) {
  const events = React.useMemo(() => buildTimeline(scan, logs), [scan, logs]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <History className="size-4 text-primary" aria-hidden="true" />
          Execution timeline
        </CardTitle>
        <CardDescription>
          Lifecycle milestones and phase transitions recorded by the backend.
          {logsTruncated
            ? " Only the loaded log window is shown, so very early phases may be missing."
            : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {events.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            No execution events recorded yet.
          </p>
        ) : (
          <ol className="relative space-y-0 border-l border-border pl-6 [margin-left:0.7rem]">
            {events.map((event, index) => (
              <li key={event.key} className="relative pb-5 last:pb-0">
                <span
                  className={cn(
                    "absolute top-0 -left-[1.95rem] flex size-7 items-center justify-center rounded-full border",
                    KIND_CLASS[event.kind],
                  )}
                >
                  {KIND_ICON[event.kind]}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium">{event.title}</p>
                    <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Clock className="size-3" aria-hidden="true" />
                      {formatDate(event.at)}
                    </p>
                  </div>
                  {event.description && (
                    <p className="text-xs break-words text-muted-foreground">
                      {event.description}
                    </p>
                  )}
                </div>
                {index === events.length - 1 &&
                  !TERMINAL_SCAN_STATUSES.has(scan.status) && (
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Flag className="size-3" aria-hidden="true" />
                      Execution still in progress…
                    </p>
                  )}
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
