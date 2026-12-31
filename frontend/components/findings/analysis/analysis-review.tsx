"use client"

import { BadgeCheck, Trash2, UserRound } from "lucide-react"

import { canBeReviewed } from "@/components/findings/analysis/analysis-meta"
import { DecisionForm } from "@/components/findings/analysis/decision-form"
import { ReviewStateBadge } from "@/components/shared/badges"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { Panel } from "@/components/shared/panel"
import { Button } from "@/components/ui/button"
import { useCancelAnalysis, useReviewAnalysis } from "@/lib/api/analyses"
import type { Analysis, AnalysisProposal } from "@/lib/api/models"
import { formatDateTime } from "@/lib/utils"

/** The decision of a person about a proposal: made once, and never mixed with the proposal. */
export function AnalysisReview({
  findingId,
  item,
  proposal,
  canEdit,
}: {
  findingId: string
  item: Analysis
  proposal: AnalysisProposal
  canEdit: boolean
}) {
  if (proposal.reviewedVerdict) {
    return (
      <Panel
        icon={BadgeCheck}
        title="What a person decided"
        description={[
          proposal.reviewedBy?.name ?? "Somebody who left",
          proposal.reviewedAt && formatDateTime(proposal.reviewedAt),
        ]
          .filter(Boolean)
          .join(", ")}
      >
        <div className="flex flex-col items-start gap-3">
          <ReviewStateBadge value={proposal.reviewedVerdict} />
          {proposal.reviewComment ? (
            <p className="max-w-prose text-sm break-words whitespace-pre-line">
              {proposal.reviewComment}
            </p>
          ) : null}
        </div>
      </Panel>
    )
  }
  if (!canBeReviewed(item)) return null
  if (!canEdit) {
    return (
      <Panel
        icon={UserRound}
        title="Nobody decided yet"
        description="A pentester of the project, its owner or an administrator can."
      >
        <ReviewStateBadge value="UNREVIEWED" />
      </Panel>
    )
  }
  return <ReviewForm findingId={findingId} item={item} />
}

function ReviewForm({ findingId, item }: { findingId: string; item: Analysis }) {
  const review = useReviewAnalysis(findingId)
  const cancel = useCancelAnalysis(findingId)
  const [dialog, confirm] = useConfirm()
  return (
    <Panel
      icon={UserRound}
      title="Your decision"
      description="Read the evidence first. You can disagree with the AI: its proposal is kept beside yours."
    >
      <DecisionForm
        hint="Kept with this analysis, and shown to the agent the next time."
        saving={review.isPending}
        disabled={cancel.isPending}
        onSave={(body, options) => review.mutate({ id: item.id, body }, options)}
      >
        {item.status === "WAITING_FOR_REVIEW" ? (
          <Button
            type="button"
            variant="outline"
            disabled={review.isPending || cancel.isPending}
            onClick={() =>
              confirm({
                icon: Trash2,
                title: "Discard this proposal?",
                description:
                  "It is deleted, and the finding stays as it is. You can start another analysis.",
                confirmLabel: "Discard proposal",
                destructive: true,
                onConfirm: () => cancel.mutate(item.id),
              })
            }
          >
            Discard proposal
          </Button>
        ) : null}
      </DecisionForm>
      {dialog}
    </Panel>
  )
}
