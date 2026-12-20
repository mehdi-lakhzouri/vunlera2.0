"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileDown, FileX, RefreshCw } from "lucide-react";
import { GenerateReportDialog } from "@/components/reports/generate-report-dialog";
import { useSession } from "@/lib/auth/session";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { FindingStatusBadge } from "@/components/findings/list/findings-badges";
import { AutomatedVerdictPanel } from "@/components/findings/review/automated-verdict-panel";
import { LlmExplanationPanel } from "@/components/findings/review/llm-explanation-panel";
import { HttpEvidencePanel } from "@/components/findings/review/http-evidence-panel";
import { AnalystDecisionForm } from "@/components/findings/review/analyst-decision-form";
import { DecisionHistory } from "@/components/findings/review/decision-history";
import {
  AnalystDecisionBadge,
  AnalystDecisionPending,
  AiVerdictBadge,
  AiVerdictPending,
  ReviewPriorityMeter,
} from "@/components/findings/review/judgement-badges";
import { ScannerFactsPanel } from "@/components/findings/review/scanner-facts-panel";
import { VerificationPlanPanel } from "@/components/findings/review/verification-plan-panel";
import { ApiError } from "@/lib/api/errors";
import {
  aiVerdictApi,
  analystDecisionsApi,
  findingsApi,
  verificationPlanApi,
} from "@/lib/sample-data";
import { animations } from "@/lib/ui/animations";
import { isAiVerdictReused } from "@/lib/findings/ai-verdict";
import { cn } from "@/lib/utils";

/**
 * The analyst review workspace (Gate G11).
 *
 * ## Why this is a page and not another tab in the detail sheet
 *
 * Reviewing a finding means holding four things at once: what the scanner
 * observed, what the AI concluded and on what evidence, what to do to settle it,
 * and what you decide. In a 640px drawer those queue up behind each other and
 * an analyst loses sight of the scanner facts at the moment they are deciding.
 * Here they sit side by side: evidence on the left, judgement on the right.
 *
 * The detail sheet keeps its quick-look job and links here.
 *
 * A missing verdict, plan or decision is a NORMAL state: only the finding itself
 * may turn the page into an error.
 */
export default function FindingReviewPage() {
  const params = useParams<{ id: string }>();
  const findingId = params.id;
  const router = useRouter();

  const { user } = useSession();
  const canExport = user !== null && user.role !== "VIEWER";
  const [reportOpen, setReportOpen] = React.useState(false);

  // A question the analyst chose to answer, carried to the decision form. The
  // nonce lets the same question be chosen twice — the text alone could not tell
  // a repeat click from a re-render.
  const [rationaleSeed, setRationaleSeed] = React.useState<{
    text: string;
    nonce: number;
  } | null>(null);
  const planRef = React.useRef<HTMLDivElement>(null);

  const { data, error, isPending, refetch } = useQuery({
    queryKey: ["scanning", "finding", findingId],
    queryFn: async () => {
      const { data: finding } = await findingsApi.detail(findingId);
      const [status, explanation, httpEvidence, plan, decisions] =
        await Promise.all([
          aiVerdictApi.get(findingId),
          aiVerdictApi.explanation(findingId),
          aiVerdictApi.httpEvidence(findingId),
          verificationPlanApi.get(findingId),
          analystDecisionsApi.history(findingId),
        ]);
      return {
        finding,
        verdict: status.data.verdict,
        explanation: explanation.data,
        httpEvidence: httpEvidence.data,
        plan: plan.data,
        decisions: decisions.data,
      };
    },
  });

  if (isPending) return <ReviewSkeleton />;

  if (!data) {
    return (
      <>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileX />
            </EmptyMedia>
            <EmptyTitle>Finding unavailable</EmptyTitle>
            <EmptyDescription>
              {error instanceof ApiError
                ? error.message
                : "It may have been deleted, or you may not have access to its project."}
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button variant="outline" onClick={() => router.push("/findings")}>
              <ArrowLeft className="size-4" />
              Back to findings
            </Button>
          </EmptyContent>
        </Empty>
      </>
    );
  }

  const { finding, verdict, explanation, httpEvidence, plan, decisions } = data;
  const live = decisions.find((decision) => !decision.isSuperseded) ?? null;

  return (
    <div className={cn("space-y-6", animations.pageEnter)}>
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Button
              variant="ghost"
              size="sm"
              className="-ml-2 mb-1 h-7 text-muted-foreground"
              onClick={() => router.push("/findings")}
            >
              <ArrowLeft className="size-3.5" />
              Findings
            </Button>
            <h1 className="text-xl font-semibold tracking-tight">
              {finding.title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {finding.target.name}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <FindingStatusBadge status={finding.status} />
            {/*
              This page already assembles exactly what a report contains —
              scanner facts, the verdict, the explanation, the HTTP proof and
              the analyst decision — so it is the natural place to export one.
              Hidden from VIEWERs, who only read.
            */}
            {canExport && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setReportOpen(true)}
              >
                <FileDown className="size-4" />
                Generate report
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => void refetch()}>
              <RefreshCw className="size-4" />
              Refresh
            </Button>
          </div>
        </div>

        {/*
          The three judgements, side by side, in three different FORMS.
          Doc 16 §8 forbids them sharing a badge, a column or a colour scale —
          so a meter, a dashed outline and a solid fill, each with its own icon
          and its own word for whose judgement it is. The distinction survives
          greyscale, colour-blindness, and a screenshot pasted into a report.
        */}
        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <ReviewPriorityMeter ai={finding.ai} />

            <div className="space-y-2">
              <p className="text-sm font-medium">AI verdict</p>
              {verdict ? (
                <AiVerdictBadge
                  verdict={verdict.verdict}
                  confidence={verdict.confidence}
                  reused={isAiVerdictReused(verdict)}
                />
              ) : (
                <AiVerdictPending />
              )}
              <p className="text-xs text-muted-foreground">
                Advice. Never a disposition.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Analyst decision</p>
              {live ? (
                <AnalystDecisionBadge
                  decision={live.decision}
                  analystName={live.analyst.displayName}
                />
              ) : (
                <AnalystDecisionPending />
              )}
              <p className="text-xs text-muted-foreground">
                The authoritative answer.
              </p>
            </div>
          </CardContent>
        </Card>
      </header>

      <GenerateReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        scope="FINDING"
      />

      {/*
        Evidence left, judgement right. An analyst reads across, not down — the
        scanner facts and the AI's reasoning must stay visible while the decision
        is being made, which is the whole argument for a page over a drawer.
      */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="space-y-6">
          <ScannerFactsPanel finding={finding} />

          {/*
            Three sections, three headings, never merged: what the
            deterministic system decided, what a model wrote about it
            afterward, and — in the right-hand column — the analyst's
            authoritative call. Doc 16 §8's separation applies here too.
          */}
          <AutomatedVerdictPanel
            verdict={verdict}
            hasPlan={plan !== null}
            onOpenPlan={() =>
              planRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start",
              })
            }
          />

          <HttpEvidencePanel
            evidence={httpEvidence}
          />

          <LlmExplanationPanel
            explanation={explanation}
            onUseFeedbackPrompt={(prompt) =>
              setRationaleSeed({ text: prompt, nonce: Date.now() })
            }
          />
        </div>

        <div className="space-y-6">
          <AnalystDecisionForm
            aiVerdict={verdict?.verdict ?? null}
            current={live}
            rationaleSeed={rationaleSeed}
          />

          <div ref={planRef} className="scroll-mt-6">
            <VerificationPlanPanel plan={plan} />
          </div>

          <DecisionHistory decisions={decisions} />
        </div>
      </div>
    </div>
  );
}

function ReviewSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Skeleton className="h-7 w-72" />
        <Skeleton className="h-24 w-full rounded-2xl" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)]">
        <div className="space-y-6">
          <Skeleton className="h-64 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
        <div className="space-y-6">
          <Skeleton className="h-96 w-full rounded-2xl" />
          <Skeleton className="h-48 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
