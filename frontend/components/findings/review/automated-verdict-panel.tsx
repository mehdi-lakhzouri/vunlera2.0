"use client";

import * as React from "react";
import { Bot, ChevronRight, Fingerprint, Info } from "lucide-react";

import type { AiAgentVerdict } from "@/lib/api/types";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  getAiVerdictEvidence,
  getAiVerdictRun,
  isAiVerdictReused,
} from "@/lib/findings/ai-verdict";
import { ReasoningTrace, TraceContaminationNotice } from "./reasoning-trace";
import { AiVerdictBadge, DetectionImpactAxes } from "./judgement-badges";
import { PanelCard } from "./panel-card";

/**
 * Section 1 of 3: the automated deterministic verdict.
 *
 * ## What belongs here and what does not
 *
 * TRUE_POSITIVE / FALSE_POSITIVE here were DEMONSTRATED by a deterministic
 * HTTP recipe against captured evidence — never derived from an LLM
 * confidence band (`AiLikelihoodBand` is a separate, non-authoritative
 * signal computed elsewhere and never merged into this value). INCONCLUSIVE
 * is rendered as a processing status ("needs more evidence"), not as a third
 * value on the same scale as the other two.
 *
 * The model-written prose explaining the verdict lives in a sibling panel
 * (`LlmExplanationPanel`) on purpose: this panel only ever shows what the
 * system decided and the machine-generated rationale sentence it decided
 * with, so a reader can never confuse a generated explanation for the
 * verdict itself.
 *
 * ## Why abstention gets real estate here too
 *
 * On the corpus this was built against, abstention was common. Doc 16 §6
 * calls it a first-class success, not a failure to render — so it states
 * what stopped the investigation and points at the verification plan as the
 * next step, rather than rendering a blank that could be misread as "clean".
 */
export function AutomatedVerdictPanel({
  verdict,
  loading,
  hasPlan,
  onOpenPlan,
}: {
  verdict: AiAgentVerdict | null;
  loading: boolean;
  hasPlan: boolean;
  onOpenPlan: () => void;
}) {
  if (loading) {
    return (
      <PanelCard
        accent="indigo"
        icon={<Bot className="size-4" />}
        title="Automated deterministic verdict"
      >
        <Skeleton className="h-32 w-full rounded-2xl" />
      </PanelCard>
    );
  }

  if (!verdict) {
    return (
      <PanelCard
        accent="indigo"
        icon={<Bot className="size-4" />}
        title="Automated deterministic verdict"
      >
        <Empty className="border-0 p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Bot />
            </EmptyMedia>
            <EmptyTitle>
              The automated system has not reviewed this finding
            </EmptyTitle>
            <EmptyDescription>
              Investigation runs after a scan completes, and is unavailable
              while the AI module is switched off. Nothing here is waiting on
              you.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </PanelCard>
    );
  }

  const abstained = verdict.verdict === "INCONCLUSIVE";
  const informational = verdict.verdict === "INFORMATIONAL";
  const run = getAiVerdictRun(verdict);

  return (
    <div className="space-y-3">
      <PanelCard
        accent="indigo"
        icon={<Bot className="size-4" />}
        title="Automated deterministic verdict"
        action={
          <AiVerdictBadge
            verdict={verdict.verdict}
            confidence={verdict.confidence}
            reused={isAiVerdictReused(verdict)}
          />
        }
      >
        {abstained ? (
          <div className="space-y-3">
            <p className="text-sm font-medium">
              Needs more evidence — a processing status, not a verdict.
            </p>
            <p className="text-sm text-muted-foreground">
              It investigated and judged the available evidence insufficient
              to demonstrate TRUE POSITIVE or FALSE POSITIVE. That is a
              stated outcome, not a missing one, and it leaves the question
              with you.
            </p>

            {hasPlan ? (
              <>
                <Separator />
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-muted-foreground">
                    A manual verification plan is ready for this finding.
                  </p>
                  <Button variant="outline" size="sm" onClick={onOpenPlan}>
                    What you can do next
                    <ChevronRight className="size-4" />
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        ) : informational ? (
          <div className="space-y-3">
            <p className="text-sm font-medium">
              This is a descriptive identification, not a vulnerability.
            </p>
            <p className="text-sm text-muted-foreground">
              A deterministic recipe confirmed the scanner correctly
              identified this request&apos;s shape (e.g. a login request or a
              session-management response). There is no true/false-positive
              question to settle here.
            </p>
            <p className="text-sm">{verdict.rationale}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {/*
              The verdict's OWN rationale, always, and always first. On a
              recipe verdict this is the machine sentence naming the reason
              codes — short, unreadable, and the only line here the system
              stands behind. The generated explanation lives in the sibling
              panel and elaborates it; it is never allowed to stand in for it.
            */}
            <p className="text-sm">{verdict.rationale}</p>
            {/*
              The two axes behind the verdict, when the pipeline computed them
              (v2 only). Placed above the evidence summary because it reframes
              what the verdict MEANS: a confirmed detection whose impact needs
              context is not the same claim as a demonstrated vulnerability.
              Absent — not blank — on v1 verdicts, which never split the two.
            */}
            <DetectionImpactAxes
              detection={verdict.detectionVerdict}
              assessment={verdict.securityAssessment}
            />
            <EvidenceSummary verdict={verdict} />
            <div className="flex items-start gap-2 rounded-xl border p-3">
              <Info className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
              <p className="text-xs text-muted-foreground">
                Demonstrated against captured HTTP evidence — see the HTTP
                evidence panel below for the request/response bytes this was
                decided from. This changes nothing about the finding until an
                analyst records a decision.
              </p>
            </div>
          </div>
        )}
      </PanelCard>

      <TraceContaminationNotice verdict={verdict} />
      <ReasoningTrace verdict={verdict} />

      <p className="text-xs text-muted-foreground">
        {run ? (
          <>
            Model {run.modelRevision} · prompt {run.promptVersion}
            {run.registryVersion ? ` · rules ${run.registryVersion}` : ""}
          </>
        ) : (
          "Run metadata not recorded"
        )}
        {" · "}
        {new Date(verdict.createdAt).toLocaleString()}
      </p>
    </div>
  );
}

/** The recipe's own evidence facts — status, version and integrity result, restated compactly beside the rationale. Full bytes live in the HTTP evidence panel. */
function EvidenceSummary({ verdict }: { verdict: AiAgentVerdict }) {
  const evidence = getAiVerdictEvidence(verdict);

  if (!evidence) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1">
          <Fingerprint className="size-3.5 shrink-0" />
          evidence metadata not recorded
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1">
        <Fingerprint className="size-3.5 shrink-0" />
        evidence {evidence.status ?? "unknown"}
      </span>
      {evidence.recipeVersion ? <span>· recipe {evidence.recipeVersion}</span> : null}
      <span>
        · integrity{" "}
        <span
          className={
            evidence.integrityVerified
              ? "text-emerald-600"
              : "font-medium text-red-600"
          }
        >
          {evidence.integrityVerified ? "verified" : "NOT verified"}
        </span>
      </span>
      {evidence.decision ? <span>· {evidence.decision}</span> : null}
    </div>
  );
}
