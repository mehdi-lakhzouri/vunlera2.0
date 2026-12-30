"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { BadgeCheck, CircleHelp, ShieldAlert, ShieldCheck, Trash2, UserRound } from "lucide-react"
import { z } from "zod"

import { canBeReviewed } from "@/components/findings/analysis/analysis-meta"
import { ChoiceField, type Choice } from "@/components/forms/choice-field"
import { FormAlert, showErrors, SubmitButton, TextareaField } from "@/components/forms/fields"
import { ReviewStateBadge } from "@/components/shared/badges"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { Panel } from "@/components/shared/panel"
import { Button } from "@/components/ui/button"
import { FieldGroup } from "@/components/ui/field"
import { useCancelAnalysis, useReviewAnalysis } from "@/lib/api/analyses"
import type { Analysis, AnalysisProposal, FindingVerdict } from "@/lib/api/models"
import { formatDateTime } from "@/lib/utils"

const VERDICTS = [
  {
    value: "TRUE_POSITIVE",
    label: "True positive",
    icon: ShieldAlert,
    hint: "The evidence shows the weakness.",
  },
  {
    value: "FALSE_POSITIVE",
    label: "False positive",
    icon: ShieldCheck,
    hint: "Something shows that it is not there. Missing evidence is not enough.",
  },
  {
    value: "INCONCLUSIVE",
    label: "Inconclusive",
    icon: CircleHelp,
    hint: "What was kept does not allow to say.",
  },
] as const satisfies readonly (Choice & { value: FindingVerdict })[]

const MAX_COMMENT = 400

const schema = z.object({
  verdict: z.enum(["TRUE_POSITIVE", "FALSE_POSITIVE", "INCONCLUSIVE"], {
    message: "Choose one of them.",
  }),
  comment: z.string().trim().max(MAX_COMMENT, `${MAX_COMMENT} characters at most.`),
})
type Values = z.infer<typeof schema>

/** The decision of a person: made once, and never mixed with the proposal. */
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
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    // Nothing is chosen in advance: the proposal must not decide for the person.
    defaultValues: { verdict: "" as FindingVerdict, comment: "" },
  })
  const { control, handleSubmit, setError, formState } = form
  const pending = review.isPending || cancel.isPending

  const submit = handleSubmit(({ verdict, comment }) => {
    const { label } = VERDICTS.find(({ value }) => value === verdict)!
    confirm({
      icon: BadgeCheck,
      title: `Save "${label}"?`,
      description:
        "It becomes the state of the finding, under your name. To change it, you will need another analysis.",
      confirmLabel: "Save my decision",
      onConfirm: () =>
        review.mutate(
          { id: item.id, body: { verdict, comment: comment || null } },
          { onError: (error) => showErrors(error, setError, ["verdict", "comment"]) },
        ),
    })
  })

  return (
    <Panel
      icon={UserRound}
      title="Your decision"
      description="Read the evidence first. You can disagree with the AI: its proposal is kept beside yours."
    >
      <form noValidate onSubmit={submit}>
        <FieldGroup>
          <ChoiceField
            control={control}
            name="verdict"
            label="Verdict"
            need="required"
            choices={VERDICTS}
            columns="md:grid-cols-3"
          />
          <TextareaField
            control={control}
            name="comment"
            label="Why"
            need="optional"
            maxLength={MAX_COMMENT}
            description="Kept with this analysis, and shown to the agent the next time. No password, key or personal data."
          />
          <FormAlert key={formState.submitCount}>{formState.errors.root?.message}</FormAlert>
          <div className="flex flex-wrap justify-end gap-2">
            {item.status === "WAITING_FOR_REVIEW" ? (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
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
            <SubmitButton pending={review.isPending} disabled={pending}>
              Save my decision
            </SubmitButton>
          </div>
        </FieldGroup>
      </form>
      {dialog}
    </Panel>
  )
}
