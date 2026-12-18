"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, FileDown, FileX, RefreshCw } from "lucide-react";
import { GenerateReportDialog } from "@/components/reports/generate-report-dialog";
import { useAuth } from "@/lib/auth/auth-context";
import { toast } from "sonner";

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
import { ApiError } from "@/lib/api/client";
import {
  aiVerdictApi,
  analystDecisionsApi,
  findingsApi,
  verificationPlanApi,
} from "@/lib/api/endpoints";
import type {
  AiAgentVerdict,
  AiVerdictExplanation,
  AnalystDecision,
  FindingHttpEvidence,
  VerificationPlan,
  ZapFinding,
} from "@/lib/api/types";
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
 * ## The four things are loaded independently
 *
 * Only the finding gates existence. A missing verdict, plan or decision is a
 * NORMAL state — the queue may not have reached this finding, the AI module may
 * be off — and none of them may collapse the page into an error. That is the
 * same rule the scan detail page follows, and the same rule the backend follows
 * when it returns null rather than 404 for an absent verdict.
 */
export default function FindingReviewPage() {
  const params = useParams<{ id: string }>();
  const findingId = params.id;
  const router = useRouter();

  const { user } = useAuth();
  // Exporting requires project write access; VIEWERs are refused by the API, so
  // the button is not offered to them.
  const canExport = user?.role === "ADMIN" || user?.role === "PENTESTER";
  const [reportOpen, setReportOpen] = React.useState(false);

  const [finding, setFinding] = React.useState<ZapFinding | null>(null);
  const [verdict, setVerdict] = React.useState<AiAgentVerdict | null>(null);

  const [advisoryLoading, setAdvisoryLoading] = React.useState(true);
  const [explanation, setExplanation] =
    React.useState<AiVerdictExplanation | null>(null);
  const [explaining, setExplaining] = React.useState(false);
  const [httpEvidence, setHttpEvidence] =
    React.useState<FindingHttpEvidence | null>(null);
  const [httpEvidenceLoading, setHttpEvidenceLoading] = React.useState(true);
  const [httpEvidenceError, setHttpEvidenceError] = React.useState<unknown>(
    null,
  );
  // A question the analyst chose to answer, carried to the decision form. The
  // nonce lets the same question be chosen twice — the text alone could not tell
  // a repeat click from a re-render.
  const [rationaleSeed, setRationaleSeed] = React.useState<{
    text: string;
    nonce: number;
  } | null>(null);
  const [plan, setPlan] = React.useState<VerificationPlan | null>(null);
  const [decisions, setDecisions] = React.useState<AnalystDecision[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<unknown>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [regenerating, setRegenerating] = React.useState(false);
  const [serverViolations, setServerViolations] = React.useState<string[]>([]);

  const planRef = React.useRef<HTMLDivElement>(null);

  const load = React.useCallback(async () => {
    let loaded: ZapFinding | null = null;
    try {
      const { data } = await findingsApi.detail(findingId);
      loaded = data;
      setFinding(data);
      setLoadError(null);
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
    if (!loaded) return;

    // Advisory surfaces, every one of them optional. `allSettled` so a 403 on
    // one panel cannot blank the other three.
    setAdvisoryLoading(true);
    setHttpEvidenceLoading(true);
    await Promise.allSettled([
      // UNWRAP the envelope. The endpoint returns
      // `{ analysisState, verdict, lastRun }`; assigning the whole response to
      // the verdict state renders `[object Object]` and loses the confidence,
      // because every consumer below reads `verdict.verdict`.
      // The response also carries `analysisState` and `lastRun`, which say WHY
      // there is no verdict when there is none — `UNSETTLED` with
      // `lastRun.technicalFailure` false means the pipeline looked and declined
      // (an analyst decides), true means the last attempt failed for
      // infrastructure reasons and nothing was concluded. Not surfaced yet.
      aiVerdictApi.get(findingId).then(({ data }) => setVerdict(data.verdict)),
      // The stored explanation only. Generating it is an explicit act, because
      // it queues work on a GPU that runs one job at a time and a page load must
      // not be able to do that.
      aiVerdictApi
        .explanation(findingId)
        .then(({ data }) => setExplanation(data)),
      verificationPlanApi.get(findingId).then(({ data }) => setPlan(data)),
      analystDecisionsApi
        .history(findingId)
        .then(({ data }) => setDecisions(data)),
      (async () => {
        try {
          const { data } = await aiVerdictApi.httpEvidence(findingId);
          setHttpEvidence(data);
          setHttpEvidenceError(null);
        } catch (error) {
          setHttpEvidenceError(error);
        } finally {
          setHttpEvidenceLoading(false);
        }
      })(),
    ]);
    setAdvisoryLoading(false);
  }, [findingId]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const live = decisions.find((decision) => !decision.isSuperseded) ?? null;

  async function submitDecision(input: {
    decision: AnalystDecision["decision"];
    rationale: string | null;
    overrideReason: string | null;
    supersedesDecisionId: string | null;
  }) {
    if (!finding) return;
    setSubmitting(true);
    setServerViolations([]);
    try {
      await analystDecisionsApi.submit(finding.projectId, findingId, input);
      toast.success("Decision recorded.");
      await load();
    } catch (error) {
      if (error instanceof ApiError) {
        // The backend is authoritative on these rules. Its violations are
        // rendered verbatim, so a drift between its checks and the client-side
        // mirror shows up as a visible disagreement rather than being swallowed.
        setServerViolations(
          error.details?.map((detail) => detail.message) ?? [error.message],
        );
      } else {
        toast.error("Could not record the decision.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Asks the model to explain the verdict.
   *
   * `null` back is a NORMAL outcome, not a failure: the AI plane may be switched
   * off, the compute service may be unreachable, or the model may have declined
   * because the recorded facts were too thin to build a check from. Each is told
   * apart in the toast, because "nothing happened" with no reason is the state
   * that gets a feature reported as broken.
   */
  async function explainVerdict() {
    setExplaining(true);
    try {
      const { data } = await aiVerdictApi.explain(findingId);
      setExplanation(data);
      if (!data) {
        toast.message("No explanation was written.", {
          description:
            "The AI service is unavailable, or the recorded evidence was too " +
            "thin to build a check from. The verification plan still applies.",
        });
      }
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Could not reach the explanation service.",
      );
    } finally {
      setExplaining(false);
    }
  }

  async function regeneratePlan() {
    if (!finding) return;
    setRegenerating(true);
    try {
      const { data } = await verificationPlanApi.regenerate(
        finding.projectId,
        findingId,
      );
      setPlan(data);
      toast.success("Verification plan rebuilt.");
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Could not rebuild the plan.",
      );
    } finally {
      setRegenerating(false);
    }
  }

  if (loading) return <ReviewSkeleton />;

  if (!finding) {
    return (
      <>
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileX />
            </EmptyMedia>
            <EmptyTitle>Finding unavailable</EmptyTitle>
            <EmptyDescription>
              {loadError instanceof ApiError
                ? loadError.message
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
              Hidden from VIEWERs, who cannot export (see the roles matrix).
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
            <Button variant="ghost" size="sm" onClick={() => void load()}>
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
        projectId={finding.projectId}
        findingId={finding.id}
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
            loading={advisoryLoading}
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
            loading={httpEvidenceLoading}
            error={httpEvidenceError}
          />

          <LlmExplanationPanel
            explanation={explanation}
            explaining={explaining}
            onGenerate={() => void explainVerdict()}
            onUseFeedbackPrompt={(prompt) =>
              setRationaleSeed({ text: prompt, nonce: Date.now() })
            }
            disabled={!verdict}
          />
        </div>

        <div className="space-y-6">
          <AnalystDecisionForm
            aiVerdict={verdict?.verdict ?? null}
            current={live}
            submitting={submitting}
            serverViolations={serverViolations}
            rationaleSeed={rationaleSeed}
            onSubmit={(input) => void submitDecision(input)}
          />

          <div ref={planRef} className="scroll-mt-6">
            <VerificationPlanPanel
              plan={plan}
              canRegenerate
              regenerating={regenerating}
              onRegenerate={() => void regeneratePlan()}
            />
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
