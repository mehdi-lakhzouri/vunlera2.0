"use client"

import * as React from "react"
import Link from "next/link"
import { CircleAlert, CirclePause, CircleSlash, Sparkles } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { AnalysisHistory } from "@/components/findings/analysis/analysis-history"
import { CATEGORIES, whyNothing } from "@/components/findings/analysis/analysis-meta"
import { AnalysisResult, HowItWasMade } from "@/components/findings/analysis/analysis-result"
import { AnalysisReview } from "@/components/findings/analysis/analysis-review"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { EmptyState } from "@/components/shared/empty-state"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { isMoving } from "@/lib/api/agent-activity"
import {
  useCancelAnalysis,
  useFindingAnalyses,
  useStartAnalysis,
} from "@/lib/api/analyses"
import type { Analyses, Analysis, AnalysisBlocker, Finding } from "@/lib/api/models"
import { useSession } from "@/lib/auth/session"
import { AI_PAGE, tabHref } from "@/lib/navigation"

/** What the agent proposes about a finding, and what a person decides. */
export function AnalysisTab({ finding }: { finding: Finding }) {
  const { data, error, refetch } = useFindingAnalyses(finding.id)
  if (error && !data) return <AiLoadError error={error} onRetry={() => void refetch()} />
  if (!data) {
    return (
      <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="h-24 rounded-3xl" />
        <Skeleton className="h-72 rounded-3xl" />
      </div>
    )
  }
  return <Content finding={finding} analyses={data} />
}

function Content({ finding, analyses }: { finding: Finding; analyses: Analyses }) {
  const { items, blocker, canEdit, category } = analyses
  const [chosen, setChosen] = React.useState<string>()
  const start = useStartAnalysis(finding.id)
  const latest = items.at(0)
  const shown = items.find(({ id }) => id === chosen) ?? latest
  const unfinished = items.some(
    (item) => isMoving(item) || item.status === "WAITING_FOR_REVIEW",
  )

  const button =
    canEdit && !blocker ? (
      <Button
        disabled={unfinished || start.isPending}
        onClick={() => start.mutate(undefined, { onSuccess: ({ id }) => setChosen(id) })}
      >
        {start.isPending ? (
          <Spinner data-icon="inline-start" />
        ) : (
          <Sparkles data-icon="inline-start" />
        )}
        {latest ? "Analyse again" : "Analyse this finding"}
      </Button>
    ) : null

  if (!latest || !shown) {
    return (
      <>
        {blocker ? <Blocked blocker={blocker} /> : null}
        <EmptyState
          icon={Sparkles}
          title="No analysis yet"
          description={
            canEdit
              ? "The agent reads what the scans kept of this finding, and proposes a verdict. It sends nothing to the application. You decide."
              : "Nobody asked the agent to assess this finding."
          }
        >
          {button}
        </EmptyState>
      </>
    )
  }

  return (
    <>
      {blocker ? <Blocked blocker={blocker} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-prose text-sm text-muted-foreground">
          {category ? `${CATEGORIES[category]}. ` : null}
          The agent only reads what was kept, and sends nothing to the application.
        </p>
        {button}
      </div>
      <div className="grid items-start gap-5 lg:grid-cols-3">
        {/* Another analysis is another decision: nothing typed goes from one to the other. */}
        <div key={shown.id} className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <One finding={finding} item={shown} canEdit={canEdit} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          {items.length > 1 ? (
            <AnalysisHistory items={items} shown={shown.id} onShow={setChosen} />
          ) : null}
          <HowItWasMade item={shown} />
        </div>
      </div>
    </>
  )
}

function One({
  finding,
  item,
  canEdit,
}: {
  finding: Finding
  item: Analysis
  canEdit: boolean
}) {
  const cancel = useCancelAnalysis(finding.id)
  const [dialog, confirm] = useConfirm()

  if (isMoving(item)) {
    const { analysis, status } = item
    return (
      <>
        <Card className="border border-primary/30 ring-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Spinner className="text-primary" />
              <span aria-live="polite">
                {analysis
                  ? "Saving the decision"
                  : status === "QUEUED"
                    ? "Waiting for its turn"
                    : "Reading the evidence"}
              </span>
            </CardTitle>
            <CardDescription>
              {analysis
                ? "A worker writes it in the finding. This page follows it by itself."
                : "It can take some minutes with a local model. You can leave this page."}
            </CardDescription>
            {canEdit && !analysis ? (
              <CardAction>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={cancel.isPending}
                  onClick={() =>
                    confirm({
                      icon: CirclePause,
                      title: "Stop this analysis?",
                      description: "Nothing it did is kept. You can start another one.",
                      confirmLabel: "Stop analysis",
                      onConfirm: () => cancel.mutate(item.id),
                    })
                  }
                >
                  <CirclePause data-icon="inline-start" /> Stop
                </Button>
              </CardAction>
            ) : null}
          </CardHeader>
        </Card>
        {dialog}
      </>
    )
  }

  if (!item.analysis) {
    const { title, description } = whyNothing(item)
    return (
      <Alert variant={item.status === "FAILED" ? "destructive" : "default"}>
        <CircleSlash />
        <AlertTitle>{title}</AlertTitle>
        <AlertDescription>
          {description} It says nothing about whether the finding is true.
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <AnalysisResult finding={finding} proposal={item.analysis}>
      <AnalysisReview
        findingId={finding.id}
        item={item}
        proposal={item.analysis}
        canEdit={canEdit}
      />
    </AnalysisResult>
  )
}

const BLOCKERS: Record<
  AnalysisBlocker,
  { title: string; description: string; tab?: string; action?: string }
> = {
  NOT_SUPPORTED: {
    title: "The agent does not support this kind of finding",
    description: `It knows: ${Object.values(CATEGORIES).join(", ")}. Its evidence stays there for you to read.`,
  },
  NO_MODEL: {
    title: "No model is ready to analyse",
    description: "The Reasoning profile of the AI settings needs a model that works.",
    tab: "profiles",
    action: "Choose a model",
  },
  CONFIDENTIAL: {
    title: "Only a local model may read this evidence",
    description:
      "It can hold confidential data, and the Reasoning profile only has models outside of your servers.",
    tab: "profiles",
    action: "Choose a local model",
  },
  AI_DISABLED: {
    title: "AI calls are stopped",
    description: "An administrator stopped them for the whole platform.",
    tab: "policy",
    action: "Open the AI policy",
  },
  UNAVAILABLE: {
    title: "The agent is not open on this server",
    description: "It is not allowed to run in this environment yet.",
  },
}

/** What to do before an analysis can start, for who can do it. */
function Blocked({ blocker }: { blocker: AnalysisBlocker }) {
  const { can } = useSession()
  const { title, description, tab, action } = BLOCKERS[blocker]
  const allowed = can("ai-settings:manage")
  return (
    <Alert>
      <CircleAlert />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {description}{" "}
        {tab ? (
          allowed ? (
            <Link href={tabHref(AI_PAGE, tab)}>{action}</Link>
          ) : (
            "Ask an administrator."
          )
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
