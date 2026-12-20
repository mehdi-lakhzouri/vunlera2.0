"use client";

import * as React from "react";
import { CircleHelp, Gauge, Info, Sparkles } from "lucide-react";

import type { FindingAiAnalysis } from "@/lib/scanning/types";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { AiStateBadge } from "./finding-ai-badges";

const GRADE_HINT: Record<string, string> = {
  A: "Substantial independent evidence was available.",
  B: "Good evidence was available.",
  C: "Limited evidence was available.",
  D: "Little evidence was available.",
  INSUFFICIENT: "Too little evidence to support any conclusion.",
};

/**
 * The AI analysis tab.
 *
 * The design constraint is honesty about what is missing. Rendering only a
 * priority score would let an analyst read "AI low" as "probably not real",
 * which is exactly the inference the data does not support — so the
 * true/false-positive state is stated explicitly as undetermined, at the top,
 * before any number.
 */
export function FindingAiPanel({ ai }: { ai: FindingAiAnalysis | null }) {
  if (!ai) {
    return (
      <div className="rounded-2xl border bg-muted/20 p-6 text-center">
        <Sparkles className="mx-auto size-5 text-muted-foreground" />
        <p className="mt-3 text-sm font-medium">No AI analysis</p>
        <p className="mt-1 text-sm text-muted-foreground">
          This finding has not been analysed. Triage runs after a scan completes
          and is unavailable when the AI module is switched off.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stated first and unconditionally: the absence of a verdict is the
          most important thing on this panel, not a footnote under a score. */}
      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
        <div className="flex items-start gap-3">
          <CircleHelp className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-500" />
          <div className="min-w-0">
            <p className="text-sm font-medium">
              True / false positive: not determined
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Vunlera does not yet judge whether this finding is real. The
              earlier scoring formula was measured against verified findings and
              ranked them backwards, so it was withdrawn rather than shown. The
              agentic workflow that replaces it is not validated yet.
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              Everything below ranks review order only.
            </p>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Gauge className="size-4 text-muted-foreground" />
            <span className="text-sm font-medium">Review priority</span>
          </div>
          <AiStateBadge ai={ai} />
        </div>

        <div className="mt-4 flex items-baseline gap-2">
          <span className="text-3xl font-semibold tabular-nums">{ai.score}</span>
          <span className="text-sm text-muted-foreground">/ 100</span>
          <Badge variant="outline" className="ml-1 rounded-xl">
            {ai.tier}
          </Badge>
        </div>

        <Separator className="my-4" />

        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted-foreground">Computed score</dt>
            <dd className="tabular-nums">{ai.rawScore}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Severity floor applied</dt>
            <dd className="tabular-nums">
              {ai.sourceFloor > 0 ? ai.sourceFloor : "None"}
              {ai.score > ai.rawScore ? (
                <span className="ml-2 text-xs text-muted-foreground">
                  raised to the floor
                </span>
              ) : null}
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Evidence grade</dt>
            <dd>
              {ai.evidenceGrade}
              <span className="ml-2 text-xs text-muted-foreground">
                {GRADE_HINT[ai.evidenceGrade] ?? ""}
              </span>
            </dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Analysed</dt>
            <dd>{new Date(ai.analysedAt).toLocaleString()}</dd>
          </div>
        </dl>

        {ai.sourceFloor > 0 ? (
          <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            AI can raise a finding&apos;s position but never lower it below the
            scanner&apos;s severity floor.
          </p>
        ) : null}
      </div>

      {ai.limitations.length > 0 ? (
        <div className="rounded-2xl border p-4">
          <p className="text-sm font-medium">What this did not consider</p>
          <ul className="mt-2 space-y-1">
            {ai.limitations.map((limitation) => (
              <li key={limitation} className="text-sm text-muted-foreground">
                {describeLimitation(limitation)}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function describeLimitation(code: string): string {
  if (code === "TP_FP_NOT_DETERMINED") {
    return "No true/false-positive determination was made.";
  }
  if (code === "INSUFFICIENT_EVIDENCE") {
    return "Evidence was insufficient to support a conclusion.";
  }
  if (code.startsWith("UNKNOWN_FACTOR:")) {
    const factor = code.slice("UNKNOWN_FACTOR:".length);
    return `${humanize(factor)} was unknown and scored neutrally.`;
  }
  return code;
}

function humanize(code: string): string {
  const text = code.replace(/^TRUTH_/, "").replace(/_/g, " ").toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
