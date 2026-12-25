"use client"

import type { FieldValues, UseFormReturn } from "react-hook-form"
import { ArrowLeft, ArrowRight } from "lucide-react"

import { FormAlert, SubmitButton } from "@/components/forms/fields"
import {
  StepPanels,
  StepsNav,
  useSteps,
  type FormStep,
} from "@/components/forms/steps"
import { FormDialog } from "@/components/shared/form-dialog"
import { Button } from "@/components/ui/button"

/**
 * A form in several steps. Something new goes through all of them, one valid step
 * after the other; something that exists is saved from any step.
 */
export function StepsDialog<T extends FieldValues>({
  form,
  steps,
  isNew,
  title,
  description,
  className,
  submitLabel,
  keepsSize = false,
  marksRequired = false,
  notice,
  onSubmit,
  onRefused,
  onClose,
}: {
  form: UseFormReturn<T>
  steps: readonly FormStep<T>[]
  isNew: boolean
  title: string
  description: string
  className?: string
  submitLabel: string
  /** For steps of a similar length: the dialog is as high as the longest. */
  keepsSize?: boolean
  /** The fields say their `need`: explains the mark under each step. */
  marksRequired?: boolean
  /** What saving entails, under every step. */
  notice?: React.ReactNode
  onSubmit: (values: T) => Promise<unknown>
  /** Puts what the API refused next to the fields. */
  onRefused: (error: unknown) => void
  onClose: () => void
}) {
  const { formState } = form
  const position = useSteps(form, steps, isNew)
  const { step, isLast, goTo, goToMistake, move } = position
  const mustContinue = isNew && !isLast

  const save = (event: React.FormEvent) =>
    form.handleSubmit(async (values) => {
      try {
        await onSubmit(values)
        onClose()
      } catch (error) {
        onRefused(error)
        goToMistake()
      }
    }, goToMistake)(event)

  return (
    <FormDialog
      title={title}
      description={description}
      className={className}
      onSubmit={(event) => {
        if (!mustContinue) return void save(event)
        event.preventDefault()
        void move(step + 1)
      }}
      onCancel={onClose}
      back={
        step > 0 ? (
          <Button type="button" variant="ghost" onClick={() => goTo(step - 1)}>
            <ArrowLeft data-icon="inline-start" />
            Back
          </Button>
        ) : null
      }
      submit={
        <>
          {isLast ? null : (
            <Button
              key="next"
              type={isNew ? "submit" : "button"}
              variant={isNew ? "default" : "outline"}
              onClick={isNew ? undefined : () => goTo(step + 1)}
            >
              Next
              <ArrowRight data-icon="inline-end" />
            </Button>
          )}
          {mustContinue ? null : (
            <SubmitButton
              key="submit"
              pending={formState.isSubmitting}
              disabled={!isNew && !formState.isDirty}
              // The second half of a double click on "Next".
              onClick={(event) => {
                if (event.detail > 1) event.preventDefault()
              }}
            >
              {submitLabel}
            </SubmitButton>
          )}
        </>
      }
    >
      <StepsNav steps={steps} step={step} onMove={(next) => void move(next)} />
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      <StepPanels {...{ steps, position, keepsSize, marksRequired }} />
      {notice}
    </FormDialog>
  )
}
