"use client"

import * as React from "react"
import { History, PenLine, UserRound } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { DecisionForm } from "@/components/findings/analysis/decision-form"
import { ReviewStateBadge } from "@/components/shared/badges"
import { Panel } from "@/components/shared/panel"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useDecide, useFindingReviews } from "@/lib/api/analyses"
import type { FindingReview } from "@/lib/api/models"
import { formatDateTime } from "@/lib/utils"

/** What people decided, and a way to decide without the agent. */
export function ManualReview({
  findingId,
  canDecide,
}: {
  findingId: string
  /** Not while the agent works, nor while a proposal waits for its own answer. */
  canDecide: boolean
}) {
  const { data, error, refetch } = useFindingReviews(findingId)
  if (error && !data) return <AiLoadError error={error} onRetry={() => void refetch()} />
  if (!data) return <Skeleton className="h-28 rounded-3xl" />
  const { items } = data
  // The only one about a proposal is already shown beside it.
  const told = items.length === 1 && items[0].analysisId !== null
  return (
    <>
      {canDecide ? <Decide findingId={findingId} again={items.length > 0} /> : null}
      {items.length > 0 && !told ? <Decisions items={items} /> : null}
    </>
  )
}

function Decide({ findingId, again }: { findingId: string; again: boolean }) {
  const [open, setOpen] = React.useState(false)
  const { mutate, isPending } = useDecide(findingId)
  return (
    <Panel
      icon={UserRound}
      title={again ? "Decide again" : "Decide without the AI"}
      description="Read the evidence first. It works for every kind of finding, and asks no model."
    >
      {open ? (
        <DecisionForm
          hint="Kept with your decision."
          saving={isPending}
          onSave={(body, { onError }) =>
            mutate(body, { onError, onSuccess: () => setOpen(false) })
          }
        >
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={() => setOpen(false)}
          >
            Cancel
          </Button>
        </DecisionForm>
      ) : (
        <Button variant="outline" onClick={() => setOpen(true)}>
          <PenLine data-icon="inline-start" /> Decide myself
        </Button>
      )}
    </Panel>
  )
}

const Decisions = ({ items }: { items: FindingReview[] }) => (
  <Panel
    icon={History}
    title="Decisions"
    description="Made by people. The first one is the state of the finding."
  >
    <ul className="flex flex-col gap-4">
      {items.map(({ verdict, comment, reviewedBy, reviewedAt, analysisId }) => (
        <li key={reviewedAt} className="flex flex-col items-start gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <ReviewStateBadge value={verdict} />
            <span className="text-xs text-muted-foreground">
              {reviewedBy?.name ?? "Somebody who left"}, {formatDateTime(reviewedAt)}
              {" · "}
              {analysisId ? "after an AI analysis" : "without the AI"}
            </span>
          </div>
          {comment ? (
            <p className="max-w-prose text-sm break-words whitespace-pre-line">{comment}</p>
          ) : null}
        </li>
      ))}
    </ul>
  </Panel>
)
