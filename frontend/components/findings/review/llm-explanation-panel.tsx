"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  ClipboardCopy,
  Loader2,
  MessageSquareQuote,
  Sparkles,
} from "lucide-react";

import type { AiVerdictExplanation } from "@/lib/api/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { animations } from "@/lib/ui/animations";
import { cn } from "@/lib/utils";
import { PanelCard } from "./panel-card";

/**
 * Section 2 of 3: the LLM explanation.
 *
 * ## Why this is a separate panel, not a tab inside the verdict
 *
 * Every verdict this product publishes comes from the deterministic HTTP
 * recipe, decided WITHOUT calling a model. This panel is model-written prose
 * about that already-decided verdict — checks an analyst can run, and the
 * value to send. Keeping it in its own section with its own heading (and its
 * own "sky" accent, a lighter shade of the automated verdict's "indigo" —
 * related, but explicitly the less authoritative half) makes it structurally
 * impossible to render as if the model had decided anything; the badge and
 * rationale above come from `AiAgentVerdict` and never move.
 *
 * ## Generate / Regenerate is always available, not just when stale
 *
 * The action lives in one place — the card header — so there is exactly one
 * button to reach for regardless of whether an explanation exists yet, is
 * current, or has drifted from the record it was written from. The stale
 * banner below explains WHY a fresh one might read differently; it does not
 * duplicate the button.
 *
 * ## What stays inert
 *
 * Payloads are copy-only text for a person to use at their own judgement —
 * there is no send affordance and no endpoint that would accept one.
 */
export function LlmExplanationPanel({
  explanation,
  explaining,
  onGenerate,
  onUseFeedbackPrompt,
  disabled = false,
}: {
  explanation: AiVerdictExplanation | null;
  explaining: boolean;
  onGenerate: () => void;
  /** Seeds the analyst decision form, so reading a question and answering it is one step. */
  onUseFeedbackPrompt?: (prompt: string) => void;
  /** True while no verdict exists yet to explain. */
  disabled?: boolean;
}) {
  const hasExplanation = explanation !== null;

  return (
    <PanelCard
      accent="sky"
      icon={<Sparkles className="size-4" />}
      title="LLM explanation"
      action={
        <Button
          variant="outline"
          size="sm"
          onClick={onGenerate}
          disabled={explaining || disabled}
        >
          {explaining ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              {hasExplanation ? "Regenerating…" : "Generating…"}
            </>
          ) : (
            <>
              <Sparkles className="size-4" />
              {hasExplanation ? "Regenerate" : "Generate"}
            </>
          )}
        </Button>
      }
    >
      {explaining && !hasExplanation ? (
        <div className="space-y-2">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      ) : !hasExplanation ? (
        <p className="text-sm text-muted-foreground">
          Not generated yet. It will describe what was observed and suggest
          concrete checks — including the value to send — so you can confirm
          or overturn the automated verdict above.
        </p>
      ) : (
        <ExplanationBody
          explanation={explanation}
          onUseFeedbackPrompt={onUseFeedbackPrompt}
        />
      )}
    </PanelCard>
  );
}

function ExplanationBody({
  explanation,
  onUseFeedbackPrompt,
}: {
  explanation: AiVerdictExplanation;
  onUseFeedbackPrompt?: (prompt: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2 rounded-xl border bg-muted/20 p-3">
        <Sparkles className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
        <p className="text-xs text-muted-foreground">
          Written by {explanation.modelRevision} from the recorded evidence.
          The verdict above was decided without it, and this cannot change
          it.
          {explanation.rejectedChecks > 0
            ? ` ${explanation.rejectedChecks} proposed check${
                explanation.rejectedChecks === 1 ? " was" : "s were"
              } withheld as unsafe or unusable.`
            : ""}
        </p>
      </div>

      {!explanation.current ? (
        <Alert className="border-amber-500/40">
          <AlertTriangle className="size-4 text-amber-600 dark:text-amber-500" />
          <AlertDescription>
            The verdict, evidence or verification plan has changed since this
            was written, so it may no longer describe what is on file. Use
            Regenerate above for a fresh one.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="space-y-2">
        <p className="text-sm leading-relaxed">{explanation.summary}</p>
        <p className="text-sm text-muted-foreground">{explanation.impact}</p>
      </div>

      {explanation.checks.length > 0 ? (
        <>
          <Separator />
          <div className="space-y-3">
            <h3 className="text-sm font-medium">How to check it yourself</h3>
            <ItemGroup className="gap-2.5">
              {explanation.checks.map((check, index) => (
                <Item key={`${check.title}-${index}`} variant="outline">
                  <ItemMedia>
                    <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
                      {index + 1}
                    </span>
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>{check.title}</ItemTitle>
                    <ItemDescription className="line-clamp-none">
                      {check.action}
                    </ItemDescription>

                    {check.payload ? (
                      <PayloadRow payload={check.payload} />
                    ) : null}

                    <dl className="mt-3 grid gap-2 sm:grid-cols-2">
                      <div className="rounded-lg border p-2">
                        <dt className="text-xs font-medium">
                          Real if you see this
                        </dt>
                        <dd className="mt-0.5 text-xs text-muted-foreground">
                          {check.confirmsTruePositive}
                        </dd>
                      </div>
                      <div className="rounded-lg border p-2">
                        <dt className="text-xs font-medium">
                          A false positive if you see this
                        </dt>
                        <dd className="mt-0.5 text-xs text-muted-foreground">
                          {check.confirmsFalsePositive}
                        </dd>
                      </div>
                    </dl>
                  </ItemContent>
                </Item>
              ))}
            </ItemGroup>
          </div>
        </>
      ) : null}

      {explanation.feedbackPrompts.length > 0 ? (
        <>
          <Separator />
          <div className="space-y-2">
            <h3 className="flex items-center gap-2 text-sm font-medium">
              <MessageSquareQuote className="size-4 text-muted-foreground" />
              What would settle this
            </h3>
            <p className="text-sm text-muted-foreground">
              Your answer to one of these is what the record is missing.
            </p>
            <ItemGroup className="gap-2">
              {explanation.feedbackPrompts.map((prompt) => (
                <Item key={prompt} variant="muted" size="sm">
                  <ItemContent>
                    <ItemDescription className="text-sm text-foreground">
                      {prompt}
                    </ItemDescription>
                  </ItemContent>
                  {onUseFeedbackPrompt ? (
                    <ItemActions>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onUseFeedbackPrompt(prompt)}
                      >
                        Answer this
                      </Button>
                    </ItemActions>
                  ) : null}
                </Item>
              ))}
            </ItemGroup>
          </div>
        </>
      ) : null}

      {explanation.caveats.length > 0 ? (
        <div className={cn(animations.sectionEnter, "rounded-xl border p-3")}>
          <p className="text-xs font-medium">What this did not establish</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            {explanation.caveats.map((caveat) => (
              <li key={caveat} className="text-xs text-muted-foreground">
                {caveat}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/**
 * A payload, with copy as the only affordance.
 *
 * Deliberately not a "send" or "run" control, and there is no endpoint one
 * could call: the product has no execution path and adding one would be a
 * threat-model change rather than a feature.
 */
function PayloadRow({ payload }: { payload: string }) {
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
    } catch {
      // A denied clipboard permission is not an error worth a toast: the
      // value is on screen and selectable.
    }
  }

  return (
    <div className="mt-2 space-y-1">
      <div className="flex items-center gap-2 rounded-lg border bg-muted/30 p-2">
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-pre text-xs">
          {payload}
        </code>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => void copy()}
          aria-label="Copy payload"
        >
          {copied ? (
            <Check className="size-3.5" />
          ) : (
            <ClipboardCopy className="size-3.5" />
          )}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Nothing sends this. Use it only if this target is in scope and you
        judge it safe.
      </p>
    </div>
  );
}
