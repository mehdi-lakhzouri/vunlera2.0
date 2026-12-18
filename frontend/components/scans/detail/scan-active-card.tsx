"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { ScanExecution } from "@/lib/api/types";
import { AlertTriangle, Pause, Play, ShieldAlert } from "lucide-react";

/** Turns a skip reason code (e.g. PRIME_FAILED) into a readable label. */
function formatSkipReason(reason: string): string {
  const label = reason.toLowerCase().replace(/_/g, " ");
  return label.charAt(0).toUpperCase() + label.slice(1);
}

const RUNNING = new Set([
  "CONFIGURING_ACTIVE_SCAN",
  "RUNNING_ACTIVE_SCAN",
  "PAUSING_ACTIVE_SCAN",
  "RESUMING_ACTIVE_SCAN",
]);

/**
 * Active Scan operational card. Renders only for ACTIVE executions. Shows safe
 * runtime/approval/candidate evidence and permitted pause/resume controls. PAUSED
 * is visually distinct from a terminal state, and the card explains that a worker
 * or daemon restart cannot be resumed.
 */
export function ScanActiveCard({
  scan,
  busy,
  onPause,
  onResume,
}: {
  scan: ScanExecution;
  busy: string | null;
  onPause: () => void;
  onResume: () => void;
}) {
  const active = scan.activeScan;
  if (!active) return null;

  const isPaused = scan.status === "PAUSED_ACTIVE_SCAN";
  const canPause = scan.status === "RUNNING_ACTIVE_SCAN";
  const isRunning = RUNNING.has(scan.status);

  return (
    <Card className="border-red-500/30">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-red-600">
            <ShieldAlert className="size-5" />
            Active Scan
          </CardTitle>
          {isPaused && (
            <Badge className="border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-500">
              Paused
            </Badge>
          )}
        </div>
        <CardDescription>
          {active.candidateMode === "REQUEST"
            ? "Active Scan uses the frozen GET/POST request snapshot and its approved JSON/form input vectors."
            : "Active Scan attacks query and path parameters of the selected, in-scope GET requests."}{" "}
          A worker or ZAP daemon restart cannot be resumed and requires a new
          execution.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline">Active</Badge>
          <Badge variant="secondary">
            {active.candidateMode === "REQUEST" ? "Request body" : "GET"}
          </Badge>
          {active.httpMethods?.map((method) => (
            <Badge key={method} variant="outline">{method}</Badge>
          ))}
          {active.contentTypes?.map((contentType) => (
            <Badge key={contentType} variant="outline">{contentType}</Badge>
          ))}
          {active.inputVectors?.map((vector) => (
            <Badge key={vector} variant="outline">{vector}</Badge>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
          <Meta label="Profile" value={active.profile ?? "—"} />
          <Meta label="Runtime id" value={active.runtimeId ?? "—"} />
          <Meta
            label="Candidates"
            value={`${active.completedCandidates}/${active.candidateCount}`}
          />
          <Meta
            label="Rate limit"
            value={
              active.maxRequestsPerSecond != null
                ? `${active.maxRequestsPerSecond} rps`
                : "—"
            }
          />
          <Meta label="ZAP version" value={active.capabilityVersion ?? "—"} />
          <Meta
            label="Approval"
            value={active.approval?.status ?? (active.approval?.required ? "required" : "n/a")}
          />
        </div>

        {active.skippedCandidates != null && active.skippedCandidates > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
            <div className="flex items-center gap-2 text-sm font-medium text-amber-700 dark:text-amber-500">
              <AlertTriangle className="size-4 shrink-0" />
              Partial coverage — {active.completedCandidates} executed,{" "}
              {active.skippedCandidates} skipped
              {active.attemptedCandidates != null
                ? ` of ${active.attemptedCandidates} attempted`
                : ""}
            </div>
            {active.skippedReasonCounts?.length ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {active.skippedReasonCounts.map((entry) => (
                  <Badge
                    key={entry.reason}
                    variant="outline"
                    className="border-amber-500/40 text-[11px] text-amber-700 dark:text-amber-500"
                  >
                    {formatSkipReason(entry.reason)}: {entry.count}
                  </Badge>
                ))}
              </div>
            ) : null}
          </div>
        )}

        {isRunning && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={!canPause || busy != null}
              onClick={onPause}
            >
              <Pause className="size-4" /> Pause
            </Button>
            {!canPause && !isPaused && (
              <span className="text-muted-foreground self-center text-xs">
                Pause is available while the scan is running.
              </span>
            )}
          </div>
        )}

        {isPaused && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={busy != null} onClick={onResume}>
              <Play className="size-4" /> Resume
            </Button>
            <span className="text-muted-foreground self-center text-xs">
              Resume continues the frozen candidate set on the same live session.
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Meta({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-muted-foreground text-xs">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}
