"use client";

import * as React from "react";
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  CircleAlert,
  Quote,
  Wrench,
} from "lucide-react";

import type { AiAgentVerdict, AiVerdictStep } from "@/lib/scanning/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemHeader,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Separator } from "@/components/ui/separator";
import { animations } from "@/lib/ui/animations";
import {
  getAiVerdictRun,
  getAiVerdictReuse,
  getAiVerdictTrace,
  isAiVerdictReused,
} from "@/lib/findings/ai-verdict";
import { cn } from "@/lib/utils";

/**
 * Why a run stopped, in words an analyst can act on.
 *
 * The enum values are precise and unreadable. "CRITIC_FORCED_ABSTENTION" tells
 * a reviewer nothing; "a second model reviewed the draft and rejected it" tells
 * them the conclusion was contested rather than never attempted, which changes
 * what they do next.
 */
const STOP_REASON: Record<string, string> = {
  CRITIC_ACCEPTED: "A reviewing pass accepted the conclusion.",
  MODEL_ABSTAINED:
    "The agent chose not to conclude — it judged the available evidence insufficient.",
  STEP_BUDGET_EXHAUSTED:
    "It ran out of investigation steps before reaching a conclusion.",
  TIME_BUDGET_EXHAUSTED: "It ran out of time before reaching a conclusion.",
  CRITIC_FORCED_ABSTENTION:
    "A reviewing pass rejected the draft conclusion, so no verdict was asserted.",
  LOOP_DETECTED:
    "It asked the same question twice, which cannot yield new information, so the run was stopped.",
  ERROR: "The run broke before it could finish.",
  VERDICT_REUSED:
    "A verdict already existed for an equivalent finding and was applied here.",
};

/** Tool names as an analyst would say them. */
const TOOL_LABEL: Record<string, string> = {
  plugin_behavior: "Checked what the scan rule actually claims",
  evidence_analysis: "Examined the evidence the scanner recorded",
  similar_findings: "Looked for similar findings in this project",
  verification_plan: "Drafted manual verification steps",
};

const ACTION_LABEL: Record<string, string> = {
  CALL_TOOL: "Used a tool",
  CONCLUDE: "Reached a conclusion",
  ABSTAIN: "Declined to conclude",
};

export function ReasoningTrace({ verdict }: { verdict: AiAgentVerdict }) {
  const [open, setOpen] = React.useState(false);
  const run = getAiVerdictRun(verdict);
  const trace = getAiVerdictTrace(verdict);
  const cited = trace.filter((step) => step.cited);
  const reuse = getAiVerdictReuse(verdict);

  // A borrowed verdict has no trace of its own, and an empty list would read as
  // "it investigated nothing". It investigated another finding — say so, and
  // point at it.
  if (isAiVerdictReused(verdict)) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex items-start gap-3">
          <Bot className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <div className="min-w-0 space-y-2">
            <p className="text-sm font-medium">
              This verdict was reasoned for a different finding
            </p>
            <p className="text-sm text-muted-foreground">
              It was computed once for an equivalent finding — same rule, same
              parameter, same method — and applied here without a fresh
              investigation. There is no reasoning trace for this finding
              because no reasoning was done for it.
            </p>
            <p className="text-sm text-muted-foreground">
              A shared verdict carries no extra weight from being shared. Ten
              findings pointing at one investigation are one investigation, not
              ten agreeing ones.
            </p>
            {reuse?.derivedFromFindingPublicId ? (
              <p className="text-xs text-muted-foreground">
                Reasoned from finding{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono">
                  {reuse.derivedFromFindingPublicId}
                </code>
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      <Card>
        <CardContent>
          <p className="text-sm font-medium">How the run ended</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {STOP_REASON[run?.stopReason ?? ""] ??
              "The run ended for an unrecorded reason."}
          </p>

          <Separator className="my-3" />

          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
            <Row
              label="Steps taken"
              value={run ? String(run.stepCount) : "Not recorded"}
            />
            <Row
              label="Steps the verdict cites"
              value={
                cited.length === 0
                  ? "None — it cited no evidence"
                  : String(cited.length)
              }
            />
            <Row
              label="Reviewed by a second pass"
              value={
                verdict.criticModelCalled === null ||
                verdict.criticModelCalled === undefined
                  ? "Not recorded"
                  : verdict.criticModelCalled
                    ? "Yes"
                    : "No — a deterministic check settled it first"
              }
            />
            <Row
              label="Deterministic check vetoed it"
              value={verdict.guardVetoed === true ? "Yes" : "No"}
            />
          </dl>
        </CardContent>
      </Card>

      {trace.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No steps were recorded for this run.
        </p>
      ) : (
        <Collapsible open={open} onOpenChange={setOpen}>
          <CollapsibleTrigger className="flex w-full items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left text-sm font-medium transition-colors hover:bg-muted/40">
            <span>
              Reasoning trace
              <span className="ml-2 font-normal text-muted-foreground">
                {trace.length} step
                {trace.length === 1 ? "" : "s"}
                {cited.length > 0 ? `, ${cited.length} cited` : ""}
              </span>
            </span>
            <ChevronDown
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform",
                open && "rotate-180",
              )}
            />
          </CollapsibleTrigger>

          <CollapsibleContent className={cn("mt-3", animations.sectionEnter)}>
            <ItemGroup>
              {trace.map((step) => (
                <TraceStep key={step.stepIndex} step={step} />
              ))}
            </ItemGroup>
          </CollapsibleContent>
        </Collapsible>
      )}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 sm:block">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="sm:mt-0.5">{value}</dd>
    </div>
  );
}

/**
 * One step, as an `Item` row.
 *
 * A cited step gets a left accent rail, because "which steps did the conclusion
 * actually rest on" is the question a reviewer is here to answer, and it must be
 * answerable by looking rather than by reading every step.
 */
function TraceStep({ step }: { step: AiVerdictStep }) {
  const title =
    step.tool !== null
      ? (TOOL_LABEL[step.tool] ?? `Used the ${step.tool} tool`)
      : (ACTION_LABEL[step.actionKind] ?? step.actionKind);

  return (
    <Item
      role="listitem"
      variant="outline"
      className={cn(
        "items-start",
        step.cited && "border-l-4 border-l-foreground/60",
      )}
    >
      <ItemMedia>
        <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
          {step.stepIndex + 1}
        </span>
      </ItemMedia>
      <ItemContent>
        <ItemHeader>
          <ItemTitle>
            <Wrench className="size-3.5 shrink-0 text-muted-foreground" />
            {title}
          </ItemTitle>
          <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
            {step.latencyMs} ms
          </span>
        </ItemHeader>

        {step.cited || !step.observationOk ? (
          <div className="flex flex-wrap items-center gap-2">
            {step.cited ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-foreground/10 px-2 py-0.5 text-[11px] font-medium">
                <Quote className="size-3" />
                cited as support
              </span>
            ) : null}
            {!step.observationOk ? (
              <span className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-500">
                <CircleAlert className="size-3" />
                failed
                {step.observationErrorCode ? ` · ${step.observationErrorCode}` : ""}
              </span>
            ) : null}
          </div>
        ) : null}

        {step.reasoning.trim() ? (
          <ItemDescription className="line-clamp-none">
            {step.reasoning}
          </ItemDescription>
        ) : null}

        {/*
          The tool's output, marked as QUOTED CONTENT rather than as the product
          speaking. It describes an attacker-influenced response, and G0 measured a
          model treating injected observation text as evidence for a confident
          verdict. A human reading the same text deserves the same warning the
          model's guard gives: this is data that was found, not a statement Vunlera
          is making. React escapes it; the framing is what stops a person acting on
          instructions embedded in a scanned response.
        */}
        <div className="mt-1 rounded-xl border bg-muted/30 p-3">
          <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            What the tool returned
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words font-mono text-xs text-foreground/90">
            {step.observationSummary}
          </p>
        </div>
      </ItemContent>
    </Item>
  );
}

/**
 * Shown when the trace contains hostile content the guard flagged.
 *
 * Separate from the step list on purpose: an analyst scrolling a trace should
 * not have to notice this for themselves.
 */
export function TraceContaminationNotice({
  verdict,
}: {
  verdict: AiAgentVerdict;
}) {
  if (verdict.guardVetoed !== true) return null;

  return (
    <Alert className={cn("border-amber-500/40", animations.alertEnter)}>
      <AlertTriangle className="size-4 text-amber-600 dark:text-amber-500" />
      <AlertTitle>A deterministic check overruled the model here</AlertTitle>
      <AlertDescription>
        The draft conclusion rested on something the rules refuse to accept as
        evidence — for example a cited step whose content tried to give
        instructions, or a tool call that failed. The verdict was downgraded
        rather than trusted. This check is code, so it cannot be talked out of
        its decision.
      </AlertDescription>
    </Alert>
  );
}
