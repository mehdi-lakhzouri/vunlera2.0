"use client";

import * as React from "react";
import {
  ClipboardCheck,
  ClipboardList,
  Copy,
  Info,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";

import type { VerificationPlan, VerificationPlanBasis } from "@/lib/api/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item";
import { Separator } from "@/components/ui/separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { PanelCard } from "./panel-card";

/**
 * How specific this plan is entitled to claim to be.
 *
 * With 5 published claim profiles out of 185, GENERIC and RULE_TYPE are the
 * ordinary case, so this cannot be a footnote. A plan that reads as tailored
 * when it is generic misleads on nearly every finding — the same failure a G9
 * precedent summary avoids by saying "similarity only" whenever nothing is
 * labelled.
 */
const BASIS: Record<
  VerificationPlanBasis,
  { label: string; detail: string }
> = {
  CLAIM_PROFILE: {
    label: "Specific to this rule",
    detail:
      "A reviewed profile records what this rule claims and what would settle it. These steps follow from that.",
  },
  RULE_TYPE: {
    label: "Based on how the rule works, not what it claims",
    detail:
      "Nobody has classified what this rule asserts yet. These steps follow only from it being a passive or active check — they tell you how to look, not what to look for.",
  },
  GENERIC: {
    label: "Generic — not specific to this rule",
    detail:
      "This rule is not in the behaviour registry, so these steps are the same ones any unclassified finding would get.",
  },
};

/** Which question a step is answering, when it is answering a named one. */
const SETTLES_LABEL: Record<string, string> = {
  RECORDED_RESPONSE: "settles it by re-reading the response",
  EVIDENCE_SPECIFICITY: "tests whether the evidence is specific",
  PRECEDENT: "weighs prior decisions in this project",
  EXTERNAL_CONTEXT: "needs facts from outside the scan",
  NOT_A_VULNERABILITY_CLAIM: "confirms no vulnerability is claimed",
};

export function VerificationPlanPanel({
  plan,
  canRegenerate,
  regenerating,
  onRegenerate,
}: {
  plan: VerificationPlan | null;
  canRegenerate: boolean;
  regenerating: boolean;
  onRegenerate: () => void;
}) {
  const [copied, setCopied] = React.useState(false);

  const copy = React.useCallback(async () => {
    if (!plan) return;
    // Plain text, numbered, with the notice attached. Whatever an analyst
    // pastes this into must carry the "nobody executed this" sentence with it —
    // which is exactly why the notice lives in the artefact rather than in the
    // chrome around it.
    const text = [
      ...plan.steps.map(
        (step) => `${step.ordinal}. ${step.instruction}\n   Expect: ${step.expectation}`,
      ),
      "",
      plan.notice,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }, [plan]);

  if (!plan) {
    return (
      <PanelCard
        accent="neutral"
        icon={<ClipboardList className="size-4" />}
        title="What you can do next"
      >
        <Empty className="border-0 p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ClipboardList />
            </EmptyMedia>
            <EmptyTitle>No verification plan yet</EmptyTitle>
            <EmptyDescription>
              A plan is drafted when the agent cannot settle a finding. This
              one has not been investigated yet, or the AI module is switched
              off.
            </EmptyDescription>
          </EmptyHeader>
          {canRegenerate ? (
            <EmptyContent>
              <Button
                variant="outline"
                size="sm"
                disabled={regenerating}
                onClick={onRegenerate}
              >
                <RefreshCw
                  className={cn("size-4", regenerating && "animate-spin")}
                />
                Draft a plan
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      </PanelCard>
    );
  }

  const basis = BASIS[plan.basis];

  return (
    <PanelCard
      accent="neutral"
      icon={<ClipboardList className="size-4" />}
      title="What you can do next"
      description={`${plan.steps.length} manual step${plan.steps.length === 1 ? "" : "s"} · ${basis.label}`}
      action={
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => void copy()}>
            {copied ? (
              <ClipboardCheck className="size-4" />
            ) : (
              <Copy className="size-4" />
            )}
            {copied ? "Copied" : "Copy"}
          </Button>
          {canRegenerate ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={regenerating}
                  onClick={onRegenerate}
                >
                  <RefreshCw
                    className={cn("size-4", regenerating && "animate-spin")}
                  />
                  Rebuild
                </Button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs">
                Rebuilds from the current templates and rule registry. The
                existing plan is kept and marked superseded — a colleague may
                already be working from it.
              </TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">{basis.detail}</p>

        {plan.stale ? (
          <Alert className="border-amber-500/30">
            <Info className="size-4 text-amber-600 dark:text-amber-500" />
            <AlertDescription>
              The templates or the rule registry have changed since this plan
              was drafted, so it may no longer be the plan today&apos;s inputs
              would produce. It is shown as it was rather than quietly
              rewritten — rebuild it when you are ready.
            </AlertDescription>
          </Alert>
        ) : null}

        {plan.redactionCount > 0 ? (
          <Alert>
            <ShieldAlert className="size-4 text-muted-foreground" />
            <AlertDescription>
              {plan.redactionCount} value
              {plan.redactionCount === 1 ? "" : "s"} from this finding{" "}
              {plan.redactionCount === 1 ? "was" : "were"} withheld from the
              steps below because {plan.redactionCount === 1 ? "it" : "they"}{" "}
              did not look safe to put in an instruction. The wording is less
              specific as a result.
            </AlertDescription>
          </Alert>
        ) : null}

        <Separator />

        <ItemGroup>
          {plan.steps.map((step) => (
            <Item key={step.ordinal} variant="outline">
              <ItemMedia>
                <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium tabular-nums">
                  {step.ordinal}
                </span>
              </ItemMedia>
              <ItemContent>
                <ItemTitle className="font-normal">
                  {step.instruction}
                </ItemTitle>
                <ItemDescription className="line-clamp-none">
                  <span className="font-medium text-foreground/80">
                    You should see:
                  </span>{" "}
                  {step.expectation}
                </ItemDescription>
                {step.settles !== "NONE" && SETTLES_LABEL[step.settles] ? (
                  <p className="text-xs text-muted-foreground">
                    {SETTLES_LABEL[step.settles]}
                  </p>
                ) : null}
              </ItemContent>
            </Item>
          ))}
        </ItemGroup>

        {/*
          Carried in the plan itself, not composed here. An export, a
          copy-paste into a ticket, or a screenshot all take this sentence
          with them — which is the point of persisting it beside the steps
          rather than rendering it as chrome.
        */}
        <div className="rounded-2xl border bg-muted/20 p-4">
          <p className="text-xs text-muted-foreground">{plan.notice}</p>
          <Separator className="my-3" />
          <p className="text-[11px] text-muted-foreground">
            Template {plan.templateVersion} · {plan.templateCode} · drafted{" "}
            {new Date(plan.createdAt).toLocaleString()}
          </p>
        </div>
      </div>
    </PanelCard>
  );
}
