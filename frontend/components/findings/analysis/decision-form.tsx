"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { BadgeCheck, CircleHelp, ShieldAlert, ShieldCheck } from "lucide-react"
import { z } from "zod"

import { ChoiceField, type Choice } from "@/components/forms/choice-field"
import { FormAlert, showErrors, SubmitButton, TextareaField } from "@/components/forms/fields"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { FieldGroup } from "@/components/ui/field"
import type { ReviewInput } from "@/lib/api/analyses"
import type { FindingVerdict } from "@/lib/api/models"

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

/** The verdict of a person, about a proposal of the agent or without any. */
export function DecisionForm({
  hint,
  saving,
  disabled,
  onSave,
  children,
}: {
  /** What becomes of the comment. */
  hint: string
  saving: boolean
  disabled?: boolean
  onSave: (body: ReviewInput, options: { onError: (error: unknown) => void }) => void
  /** Before the button that saves. */
  children?: React.ReactNode
}) {
  const [dialog, confirm] = useConfirm()
  const { control, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    // Nothing is chosen in advance: no proposal may decide for the person.
    defaultValues: { verdict: "" as FindingVerdict, comment: "" },
  })

  const submit = handleSubmit(({ verdict, comment }) => {
    const { label } = VERDICTS.find(({ value }) => value === verdict)!
    confirm({
      icon: BadgeCheck,
      title: `Save "${label}"?`,
      description:
        "It becomes the state of the finding, under your name. You can decide again later: every decision is kept.",
      confirmLabel: "Save my decision",
      onConfirm: () =>
        onSave(
          { verdict, comment: comment || null },
          { onError: (error) => showErrors(error, setError, ["verdict", "comment"]) },
        ),
    })
  })

  return (
    <>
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
            description={`${hint} No password, key or personal data.`}
          />
          <FormAlert key={formState.submitCount}>{formState.errors.root?.message}</FormAlert>
          <div className="flex flex-wrap justify-end gap-2">
            {children}
            <SubmitButton pending={saving} disabled={saving || disabled}>
              Save my decision
            </SubmitButton>
          </div>
        </FieldGroup>
      </form>
      {dialog}
    </>
  )
}
