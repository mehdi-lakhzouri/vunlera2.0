"use client";

import * as React from "react";
import {
  CircleCheck,
  CircleHelp,
  CircleSlash,
  FileQuestion,
  ShieldOff,
  TriangleAlert,
  UserCheck,
} from "lucide-react";

import type {
  AiAgentVerdictValue,
  AnalystDecision,
  AnalystDecisionValue,
} from "@/lib/api/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from "@/components/ui/item";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import {
  isOverride,
  validateDecision,
  VIOLATION_MESSAGE,
  type DecisionViolation,
} from "@/lib/findings/analyst-decision";
import { cn } from "@/lib/utils";
import { PanelCard } from "./panel-card";

/**
 * The five things an analyst can conclude, in the order they are reached for.
 *
 * Deliberately NOT the AI's three-value vocabulary. An analyst can also say
 * "real, but does not apply to us" and "I cannot decide yet", and collapsing
 * those into INCONCLUSIVE would destroy exactly the signal this form exists to
 * collect. Each carries its own sentence because "not applicable" and "could
 * not settle" get confused otherwise, and the difference matters to whoever
 * reads the queue next.
 */
const OPTIONS: {
  value: AnalystDecisionValue;
  label: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    value: "CONFIRMED_TRUE_POSITIVE",
    label: "Confirmed real",
    detail: "You verified it and the finding describes a genuine issue.",
    icon: CircleCheck,
  },
  {
    value: "CONFIRMED_FALSE_POSITIVE",
    label: "Confirmed false positive",
    detail: "You verified it and there is no issue here.",
    icon: CircleSlash,
  },
  {
    value: "NOT_APPLICABLE",
    label: "Real, but not applicable",
    detail:
      "The behaviour is as described, and it is out of scope for this system or accepted as risk.",
    icon: ShieldOff,
  },
  {
    value: "INCONCLUSIVE",
    label: "Could not settle it",
    detail:
      "You looked and the evidence available did not answer the question. A real answer, not a failure.",
    icon: CircleHelp,
  },
  {
    value: "NEEDS_MORE_EVIDENCE",
    label: "Needs more evidence",
    detail:
      "A request rather than a decision — say what would settle it and this stays on the queue.",
    icon: FileQuestion,
  },
];

export function AnalystDecisionForm({
  aiVerdict,
  current,
  submitting,
  serverViolations,
  rationaleSeed,
  onSubmit,
}: {
  /** What the AI concluded, or null if it has not run. */
  aiVerdict: AiAgentVerdictValue | null;
  /**
   * A question the analyst chose to answer, from the verdict explanation.
   *
   * APPENDED, never substituted. The point of seeding is to save retyping the
   * question, and a seed that replaced what someone had already written would
   * cost them more than it saved. Carries a nonce so choosing the same question
   * twice still appends — the value alone cannot distinguish a repeat click from
   * a re-render.
   */
  rationaleSeed: { text: string; nonce: number } | null;
  /** The live decision this one would replace, if any. */
  current: AnalystDecision | null;
  submitting: boolean;
  /** Violations the backend returned, rendered verbatim. It is authoritative. */
  serverViolations: string[];
  onSubmit: (input: {
    decision: AnalystDecisionValue;
    rationale: string | null;
    overrideReason: string | null;
    supersedesDecisionId: string | null;
  }) => void;
}) {
  const [decision, setDecision] = React.useState<AnalystDecisionValue | null>(
    null,
  );
  const [rationale, setRationale] = React.useState("");
  const [overrideReason, setOverrideReason] = React.useState("");
  const [touched, setTouched] = React.useState(false);

  // Adjusting state from a prop DURING RENDER, which is React's documented
  // alternative to an effect for exactly this: the seed is not asynchronous, and
  // an effect would render once with the old textarea and then again with the
  // new one. Guarded by the nonce so this runs once per chosen question.
  const [seededNonce, setSeededNonce] = React.useState<number | null>(null);
  if (rationaleSeed !== null && rationaleSeed.nonce !== seededNonce) {
    setSeededNonce(rationaleSeed.nonce);
    setRationale((existing) =>
      existing.trim().length === 0
        ? `${rationaleSeed.text}\n\n`
        : `${existing.trimEnd()}\n\n${rationaleSeed.text}\n\n`,
    );
  }

  const override = decision !== null && isOverride(decision, aiVerdict);

  const violations: DecisionViolation[] =
    decision === null
      ? []
      : validateDecision({ decision, rationale, overrideReason, aiVerdict });

  // Shown only after a submit attempt. Marking a form invalid before anyone has
  // typed anything is noise, not help.
  const visible = touched ? violations : [];

  function submit() {
    setTouched(true);
    if (decision === null || violations.length > 0) return;
    onSubmit({
      decision,
      rationale: rationale.trim() || null,
      overrideReason: overrideReason.trim() || null,
      supersedesDecisionId: current?.publicId ?? null,
    });
  }

  return (
    <PanelCard
      accent="teal"
      icon={<UserCheck className="size-4" />}
      title={current ? "Revise your decision" : "Record your decision"}
      description="This is the authoritative disposition. Anything the AI said is advice."
      footer={
        <p className="text-xs text-muted-foreground">
          Recording a decision never changes the scanner&apos;s report or the
          AI verdict. Both stay exactly as they were, beside your decision.
        </p>
      }
    >
      {current ? (
        <p className="text-xs text-muted-foreground">
          A decision already exists (revision {current.revision}). Submitting
          creates a new one and marks the current one superseded — nothing is
          overwritten, and the old decision stays readable.
        </p>
      ) : null}

      <Separator className="my-4" />

      <RadioGroup
        value={decision ?? ""}
        onValueChange={(value) => setDecision(value as AnalystDecisionValue)}
        className="gap-2"
      >
        <ItemGroup className="gap-2">
          {OPTIONS.map((option) => {
            const Icon = option.icon;
            const selected = decision === option.value;
            return (
              <Item
                key={option.value}
                asChild
                variant="outline"
                className={cn(
                  "cursor-pointer transition-colors",
                  selected
                    ? "border-teal-600/50 bg-teal-500/5"
                    : "hover:bg-muted/40",
                )}
              >
                <label htmlFor={`decision-${option.value}`}>
                  <ItemMedia>
                    <RadioGroupItem
                      id={`decision-${option.value}`}
                      value={option.value}
                    />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>
                      <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                      {option.label}
                    </ItemTitle>
                    <ItemDescription className="line-clamp-none">
                      {option.detail}
                    </ItemDescription>
                  </ItemContent>
                </label>
              </Item>
            );
          })}
        </ItemGroup>
      </RadioGroup>

      {override ? (
        <Alert className="mt-4 border-amber-500/30">
          <TriangleAlert className="size-4 text-amber-600 dark:text-amber-500" />
          <AlertDescription>
            This contradicts the AI verdict. Say why — that disagreement is the
            most useful thing this form collects, and it is worth nothing
            without the reason.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="mt-4 space-y-2">
        <Label htmlFor="decision-rationale" className="text-sm">
          Rationale
          {override || decision === "NEEDS_MORE_EVIDENCE" ? (
            <span className="ml-1 text-muted-foreground">(required)</span>
          ) : (
            <span className="ml-1 text-muted-foreground">(optional)</span>
          )}
        </Label>
        <Textarea
          id="decision-rationale"
          value={rationale}
          onChange={(event) => setRationale(event.target.value)}
          placeholder={
            decision === "NEEDS_MORE_EVIDENCE"
              ? "What would settle this?"
              : "What did you check, and what did you see?"
          }
          rows={3}
        />
      </div>

      {override ? (
        <div className="mt-3 space-y-2">
          <Label htmlFor="decision-override" className="text-sm">
            What the AI got wrong{" "}
            <span className="text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id="decision-override"
            value={overrideReason}
            onChange={(event) => setOverrideReason(event.target.value)}
            placeholder="Recorded separately from your own reasoning."
            rows={2}
          />
          <p className="text-xs text-muted-foreground">
            &ldquo;The AI missed X&rdquo; and &ldquo;I concluded Y&rdquo; are
            different statements, and a later reader should not have to guess
            which one they are reading.
          </p>
        </div>
      ) : null}

      {visible.length > 0 || serverViolations.length > 0 ? (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>
            <ul className="space-y-1">
              {visible.map((violation) => (
                <li key={violation}>{VIOLATION_MESSAGE[violation]}</li>
              ))}
              {serverViolations.map((message) => (
                <li key={message}>{message}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}

      <Button
        className="mt-4 w-full"
        disabled={decision === null || submitting}
        onClick={submit}
      >
        {submitting
          ? "Recording…"
          : current
            ? "Record revised decision"
            : "Record decision"}
      </Button>
    </PanelCard>
  );
}
