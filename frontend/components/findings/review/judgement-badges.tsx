"use client";

import * as React from "react";
import {
  Bot,
  CircleCheck,
  CircleHelp,
  CircleSlash,
  FileQuestion,
  Fingerprint,
  Gauge,
  Info,
  ShieldOff,
  UserCheck,
} from "lucide-react";

import type {
  AiAgentConfidence,
  AiAgentVerdictValue,
  AiDetectionVerdict,
  AiSecurityAssessment,
  AnalystDecisionValue,
  FindingAiAnalysis,
} from "@/lib/scanning/types";
// Deliberately NOT the shared <Badge>. Its variants exist to make things look
// alike, and the whole point here is that these three must not.
import { Progress } from "@/components/ui/progress";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { animations } from "@/lib/ui/animations";
import { cn } from "@/lib/utils";

/**
 * The three judgements, told apart by SHAPE before colour.
 *
 * Doc 16 §8 forbids these ever sharing a badge, a column or a colour scale, and
 * the reason is concrete: a scanner severity says how bad this would be if real,
 * AI priority says what to look at first, an AI verdict is advisory guesswork,
 * and an analyst label is the only authoritative disposition. Four different
 * claims about one row.
 *
 * Colour alone cannot carry that. It fails in greyscale, it fails for the ~8% of
 * men with a colour vision deficiency, and it fails the moment someone pastes a
 * screenshot into a report. So each judgement gets a different FORM:
 *
 *   priority  →  a meter          (a quantity, no truth claim)
 *   AI verdict →  a dashed outline (provisional by construction)
 *   analyst    →  a solid fill     (settled, authoritative)
 *
 * A dashed border reads as "not final" without a single word, and it is the
 * cheapest possible way to stop an advisory verdict being mistaken for a
 * decision. Every badge also carries an icon and spells out whose judgement it
 * is, so the distinction survives being described aloud to a screen reader.
 *
 * Colour families are kept disjoint on top of that, not instead of it:
 *   scanner risk  red / orange / yellow / blue   (already in findings-badges)
 *   AI priority   violet                          (already in finding-ai-badges)
 *   AI verdict    neutral — no family at all
 *   analyst       teal                            (unused anywhere else)
 *
 * The AI verdict is deliberately colourless. Tinting it by verdict would build
 * a fifth scale next to four existing ones and invite reading TRUE_POSITIVE as
 * a severity. The icon and the word carry the meaning instead.
 */

// ─── AI verdict ──────────────────────────────────────────────────────────────

/**
 * Deliberately literal, uppercase, unhedged. A verdict here was DEMONSTRATED
 * by a deterministic recipe against captured HTTP evidence — it is a proven
 * fact about that evidence, not a probability estimate, so it must never
 * read like one. Earlier wording ("likely real", "likely not real") is
 * exactly the confusion a probabilistic LLM confidence BAND would produce,
 * and this verdict is never derived from one (see `ScoringInputs.recipeDecision`
 * vs `AiLikelihoodBand` on the backend — two separate signals, never merged).
 */
const VERDICT_LABEL: Record<AiAgentVerdictValue, string> = {
  TRUE_POSITIVE: "TRUE POSITIVE",
  FALSE_POSITIVE: "FALSE POSITIVE",
  // Not "no verdict" and not a verdict either. The agent reached a
  // conclusion and the conclusion is that the evidence could not settle it —
  // doc 16 §6 calls abstention a first-class success. Framed as a PROCESSING
  // STATUS, never alongside TRUE POSITIVE/FALSE POSITIVE as if it were a
  // third value on the same scale.
  INCONCLUSIVE: "Needs more evidence",
  // Not a vulnerability claim at all — a descriptive ZAP identification a
  // deterministic recipe confirmed (e.g. "this looks like a login request").
  INFORMATIONAL: "Informational — not a vulnerability",
};

const VERDICT_ICON: Record<
  AiAgentVerdictValue,
  React.ComponentType<{ className?: string }>
> = {
  TRUE_POSITIVE: CircleCheck,
  FALSE_POSITIVE: CircleSlash,
  INCONCLUSIVE: CircleHelp,
  INFORMATIONAL: Info,
};

function labelUnknownToken(value: string): string {
  return value.trim()
    ? value.replaceAll("_", " ")
    : "Unknown verdict";
}

const CONFIDENCE_LABEL: Record<AiAgentConfidence, string> = {
  HIGH: "high confidence",
  MEDIUM: "medium confidence",
  LOW: "low confidence",
};

/**
 * Advisory only, and shaped to say so.
 *
 * Dashed border, no fill, no colour family. `reused` adds a marker because a
 * borrowed verdict was never reviewed for THIS finding (G6 §3) and a reviewer
 * must be able to see that rather than infer it.
 */
export function AiVerdictBadge({
  verdict,
  confidence,
  reused = false,
  className,
}: {
  verdict: AiAgentVerdictValue;
  confidence: AiAgentConfidence;
  reused?: boolean;
  className?: string;
}) {
  const verdictKey = String(verdict);
  const label =
    (VERDICT_LABEL as Partial<Record<string, string>>)[verdictKey] ??
    labelUnknownToken(verdictKey);
  const Icon =
    (VERDICT_ICON as Partial<
      Record<string, React.ComponentType<{ className?: string }>>
    >)[verdictKey] ?? CircleHelp;
  const confidenceLabel =
    (CONFIDENCE_LABEL as Partial<Record<string, string>>)[
      String(confidence)
    ] ?? "confidence not recorded";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl border border-dashed px-2.5 py-1",
            "border-muted-foreground/50 text-xs font-medium text-foreground",
            className,
          )}
        >
          <Bot className="size-3.5 shrink-0 text-muted-foreground" />
          <Icon className="size-3.5 shrink-0 text-muted-foreground" />
          <span>AI: {label}</span>
          <span className="text-muted-foreground">
            · {confidenceLabel}
          </span>
          {reused ? (
            <span className="text-muted-foreground">· shared</span>
          ) : null}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {verdict === "INFORMATIONAL"
          ? "Not a vulnerability claim. A deterministic recipe confirmed the scanner's identification is accurate, but there is nothing to assess as true/false positive here."
          : "Advisory only. The AI never decides a finding's disposition — an analyst does."}
        {reused
          ? " This verdict was reasoned for another finding in the same equivalence class and applied here; nothing reviewed it for this one."
          : ""}
      </TooltipContent>
    </Tooltip>
  );
}

/** Placeholder for a finding the agent has not reached. Never blank. */
export function AiVerdictPending({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xl border border-dashed px-2.5 py-1",
        "border-muted-foreground/30 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      <Bot className="size-3.5 shrink-0" />
      <FileQuestion className="size-3.5 shrink-0" />
      AI has not reviewed this yet
    </span>
  );
}

// ─── Detection vs impact — the two axes behind a v2 verdict ──────────────────

/**
 * Detection is not impact, drawn as two separate rows so a reader cannot read
 * one off the other.
 *
 * The whole point of the v2 refonte lives in this distinction. The old pipeline
 * published 1309 TRUE POSITIVE to 5 FALSE POSITIVE because it asked only "is the
 * pattern there?" — detection — and never "given that it is, does it matter?" —
 * impact. A Content-Security-Policy header can be genuinely absent (detection
 * CONFIRMED) and carry no security impact on a page with no attacker-influenced
 * script (impact NEEDS_CONTEXT), and calling that a vulnerability is the error
 * this display exists to prevent.
 *
 * So the two axes never share a row, an icon or a colour. Detection is stated as
 * a fact about the observation; impact is stated as a question about the finding,
 * and its NEEDS_CONTEXT value is deliberately drawn as "unsettled", not as a
 * lesser true positive. Nothing here is rendered for a v1 verdict, which never
 * split the two — both values are null and the block is absent, not blank.
 */

const DETECTION_LABEL: Record<AiDetectionVerdict, string> = {
  CONFIRMED: "Confirmed",
  REFUTED: "Refuted",
  UNKNOWN: "Unsettled",
};

const DETECTION_ICON: Record<
  AiDetectionVerdict,
  React.ComponentType<{ className?: string }>
> = {
  CONFIRMED: CircleCheck,
  REFUTED: CircleSlash,
  UNKNOWN: CircleHelp,
};

const DETECTION_HINT: Record<AiDetectionVerdict, string> = {
  CONFIRMED: "The deterministic verifier demonstrated the scanner's observation is real.",
  REFUTED: "The verifier demonstrated the observation is not real — a refuted alert.",
  UNKNOWN: "The evidence did not settle whether the observation is real.",
};

const ASSESSMENT_LABEL: Record<AiSecurityAssessment, string> = {
  SECURITY_RELEVANT: "Security relevant",
  NOT_SECURITY_RELEVANT: "No security impact",
  NEEDS_CONTEXT: "Impact needs context",
};

const ASSESSMENT_ICON: Record<
  AiSecurityAssessment,
  React.ComponentType<{ className?: string }>
> = {
  SECURITY_RELEVANT: ShieldOff,
  NOT_SECURITY_RELEVANT: CircleSlash,
  NEEDS_CONTEXT: CircleHelp,
};

const ASSESSMENT_HINT: Record<AiSecurityAssessment, string> = {
  SECURITY_RELEVANT:
    "A confirmed detection that is demonstrably a vulnerability here.",
  NOT_SECURITY_RELEVANT:
    "A confirmed detection that carries no security impact (e.g. a framework fingerprint, or a wildcard-CORS header with no credentials) — a false positive as a security finding.",
  NEEDS_CONTEXT:
    "The detection is real, but whether it is exploitable cannot be settled from the response alone. A human decides — never an automatic true positive.",
};

/**
 * The two axes, or nothing. `detection`/`assessment` are null on every v1
 * verdict; when either is null the whole block is omitted, because half of a
 * two-axis story is more misleading than none of it.
 */
export function DetectionImpactAxes({
  detection,
  assessment,
  className,
}: {
  detection: AiDetectionVerdict | null;
  assessment: AiSecurityAssessment | null;
  className?: string;
}) {
  if (detection === null || assessment === null) return null;

  const detectionKey = String(detection);
  const assessmentKey = String(assessment);
  const detectionLabel =
    (DETECTION_LABEL as Partial<Record<string, string>>)[detectionKey] ??
    labelUnknownToken(detectionKey);
  const assessmentLabel =
    (ASSESSMENT_LABEL as Partial<Record<string, string>>)[assessmentKey] ??
    labelUnknownToken(assessmentKey);
  const DetectionIcon =
    (DETECTION_ICON as Partial<
      Record<string, React.ComponentType<{ className?: string }>>
    >)[detectionKey] ?? CircleHelp;
  const AssessmentIcon =
    (ASSESSMENT_ICON as Partial<
      Record<string, React.ComponentType<{ className?: string }>>
    >)[assessmentKey] ?? CircleHelp;
  const detectionHint =
    (DETECTION_HINT as Partial<Record<string, string>>)[detectionKey] ??
    "The recorded detection value is not recognized by this frontend version.";
  const assessmentHint =
    (ASSESSMENT_HINT as Partial<Record<string, string>>)[assessmentKey] ??
    "The recorded impact value is not recognized by this frontend version.";

  return (
    <div className={cn("space-y-2 rounded-xl border p-3", className)}>
      <p className="text-xs font-medium text-muted-foreground">
        Detection is not impact
      </p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-start gap-2">
              <Fingerprint className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Detection
                </p>
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  <DetectionIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  {detectionLabel}
                </p>
              </div>
            </div>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {detectionHint}
          </TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <div className="flex items-start gap-2">
              <ShieldOff className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
                  Security impact
                </p>
                <p
                  className={cn(
                    "flex items-center gap-1.5 text-sm font-medium",
                    // NEEDS_CONTEXT reads as unsettled, not as a weaker verdict.
                    assessmentKey === "NEEDS_CONTEXT" &&
                      "text-muted-foreground",
                  )}
                >
                  <AssessmentIcon className="size-3.5 shrink-0 text-muted-foreground" />
                  {assessmentLabel}
                </p>
              </div>
            </div>
          </TooltipTrigger>
          <TooltipContent className="max-w-xs">
            {assessmentHint}
          </TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}

// ─── Analyst label ───────────────────────────────────────────────────────────

const DECISION_LABEL: Record<AnalystDecisionValue, string> = {
  CONFIRMED_TRUE_POSITIVE: "Confirmed real",
  CONFIRMED_FALSE_POSITIVE: "Confirmed false positive",
  INCONCLUSIVE: "Could not settle",
  NOT_APPLICABLE: "Not applicable here",
  NEEDS_MORE_EVIDENCE: "Needs more evidence",
};

const DECISION_ICON: Record<
  AnalystDecisionValue,
  React.ComponentType<{ className?: string }>
> = {
  CONFIRMED_TRUE_POSITIVE: CircleCheck,
  CONFIRMED_FALSE_POSITIVE: CircleSlash,
  INCONCLUSIVE: CircleHelp,
  NOT_APPLICABLE: ShieldOff,
  NEEDS_MORE_EVIDENCE: FileQuestion,
};

/**
 * The authoritative disposition. Solid fill, teal, always attributed.
 *
 * Teal is used nowhere else in the product: scanner risk is red/orange/yellow,
 * finding status is blue/green, AI priority is violet. One glance separates a
 * human decision from every machine output on the same row.
 *
 * `NEEDS_MORE_EVIDENCE` gets the same weight as the rest on purpose — it is a
 * request rather than a conclusion, and hiding it would lose exactly the signal
 * G8 exists to collect.
 */
export function AnalystDecisionBadge({
  decision,
  analystName,
  superseded = false,
  className,
}: {
  decision: AnalystDecisionValue;
  analystName?: string | null;
  superseded?: boolean;
  className?: string;
}) {
  const decisionKey = String(decision);
  const label =
    (DECISION_LABEL as Partial<Record<string, string>>)[decisionKey] ??
    labelUnknownToken(decisionKey);
  const Icon =
    (DECISION_ICON as Partial<
      Record<string, React.ComponentType<{ className?: string }>>
    >)[decisionKey] ?? CircleHelp;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          className={cn(
            "inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-xs font-medium",
            superseded
              ? "bg-muted text-muted-foreground line-through decoration-1"
              : "bg-teal-600 text-white dark:bg-teal-500 dark:text-teal-950",
            className,
          )}
        >
          <UserCheck className="size-3.5 shrink-0" />
          <Icon className="size-3.5 shrink-0" />
          <span>{label}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs">
        {superseded ? "Superseded decision. " : ""}
        Recorded by {analystName?.trim() || "an analyst"}. This is the
        authoritative disposition; the AI verdict beside it is advice.
      </TooltipContent>
    </Tooltip>
  );
}

/** No human has decided yet. Stated, not left empty. */
export function AnalystDecisionPending({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-xl border border-dotted px-2.5 py-1",
        "border-teal-600/40 text-xs font-medium text-muted-foreground",
        className,
      )}
    >
      <UserCheck className="size-3.5 shrink-0" />
      Awaiting analyst decision
    </span>
  );
}

// ─── Review priority ─────────────────────────────────────────────────────────

/**
 * A quantity, drawn as a quantity.
 *
 * Not a badge, because it is not a claim: it ranks review order and says nothing
 * about whether the finding is real. The meter form makes that legible without a
 * caption — a bar reads as "how much", where a pill reads as "what kind".
 *
 * The number is rendered `tabular-nums` so a column of these stays scannable,
 * and the source-severity floor is drawn as a notch because AI may raise a
 * finding's position and may never lower it below what the scanner said.
 */
export function ReviewPriorityMeter({
  ai,
  className,
}: {
  ai: FindingAiAnalysis | null;
  className?: string;
}) {
  if (!ai || ai.state !== "AVAILABLE") {
    return (
      <div className={cn("text-sm text-muted-foreground", className)}>
        <div className="flex items-center gap-2">
          <Gauge className="size-4" />
          <span>Review priority unavailable</span>
        </div>
      </div>
    );
  }

  const score = Math.max(0, Math.min(100, ai.score));
  const floor = Math.max(0, Math.min(100, ai.sourceFloor));

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-2 text-sm font-medium">
          <Gauge className="size-4 text-muted-foreground" />
          Review priority
        </span>
        <span className="text-sm tabular-nums text-muted-foreground">
          <span className="text-base font-semibold text-foreground">
            {score}
          </span>
          {" / 100 · "}
          {ai.tier.toLowerCase()}
        </span>
      </div>

      <div className="relative">
        <Progress
          value={score}
          aria-label={`Review priority ${score} of 100, tier ${ai.tier.toLowerCase()}. Ranks review order only; it is not an assessment of whether the finding is real.`}
          className={cn(
            "[&_[data-slot=progress-indicator]]:bg-violet-500/70",
            animations.progressTransition,
          )}
        />
        {floor > 0 ? (
          <span
            aria-hidden
            title="Scanner severity floor"
            className="absolute top-0 h-full w-px bg-foreground/40"
            style={{ left: `${floor}%` }}
          />
        ) : null}
      </div>

      <p className="text-xs text-muted-foreground">
        Ranks review order only. It is not an assessment of whether this finding
        is real.
      </p>
    </div>
  );
}
