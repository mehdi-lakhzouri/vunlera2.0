"use client"

import * as React from "react"
import { flushSync } from "react-dom"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"
import { ArrowLeft, ArrowRight, Check, type LucideIcon } from "lucide-react"

import { FormAlert, RequiredNote, SubmitButton } from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { Button } from "@/components/ui/button"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"

export interface FormStep<T extends FieldValues> {
  title: string
  icon: LucideIcon
  /** What the step asks, shown above it. */
  question?: string
  /** Checked before the next step, and where a refused value is shown. */
  fields: readonly Path<T>[]
  content: React.ReactNode
}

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
  const [{ step, from }, setPosition] = React.useState({ step: 0, from: 0 })
  const panels = React.useRef<HTMLDivElement>(null)
  const isLast = step === steps.length - 1
  const mustContinue = isNew && !isLast

  // A step is checked when it is left. From then on, its messages follow the typing.
  React.useEffect(
    () =>
      form.subscribe({
        formState: { values: true },
        callback: ({ name }) => {
          const field = name as Path<T> | undefined
          if (field && form.getFieldState(field).invalid) void form.trigger(field)
        },
      }),
    [form]
  )

  const isWrong = (field: Path<T>) => form.getFieldState(field).invalid

  const goTo = (next: number) => {
    if (next !== step) flushSync(() => setPosition({ step: next, from: step }))
    const mistake = steps[next].fields.find(isWrong)
    if (mistake) return form.setFocus(mistake)
    // The question first, when there is one: its explanations come before the fields.
    panels.current?.children[next]
      .querySelector<HTMLElement>("legend[tabindex], input, textarea, button")
      ?.focus()
  }

  /** A mistake may be in a step that is not on screen. */
  const goToMistake = () => {
    const wrong = steps.findIndex(({ fields }) => fields.some(isWrong))
    if (wrong >= 0) goTo(wrong)
  }

  const move = async (next: number) => {
    if (isNew) {
      for (let index = step; index < next; index++) {
        if (!(await form.trigger(steps[index].fields))) return goTo(index)
      }
    }
    goTo(next)
  }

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
      <ol className="-mr-2.5 -ml-1 flex items-center gap-3" aria-label="Steps">
        {steps.map(({ title, icon: Icon }, index) => {
          const done = index < step
          const current = index === step
          return (
            <React.Fragment key={title}>
              {index > 0 ? (
                <li aria-hidden="true" className="flex-1">
                  <Progress
                    value={index <= step ? 100 : 0}
                    className="h-0.5 *:duration-300 *:motion-reduce:transition-none"
                  />
                </li>
              ) : null}
              <li>
                <Button
                  type="button"
                  variant="ghost"
                  aria-current={current ? "step" : undefined}
                  onClick={() => void move(index)}
                  className={cn(
                    "h-auto p-1 sm:pr-2.5",
                    !current && "text-muted-foreground"
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full bg-muted transition-colors duration-300",
                      current && "bg-primary/15 text-primary",
                      done && "bg-primary text-primary-foreground"
                    )}
                  >
                    {done ? (
                      <Check className="animate-in duration-300 zoom-in-50 motion-reduce:animate-none" />
                    ) : (
                      <Icon />
                    )}
                  </span>
                  <span className={cn(!current && "max-sm:sr-only")}>{title}</span>
                  {done ? <span className="sr-only">, done</span> : null}
                </Button>
              </li>
            </React.Fragment>
          )
        })}
      </ol>
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      {/* Steps that keep the size share one cell. Not on a phone, where a short one
          would scroll through the height of the longest. */}
      <div ref={panels} className="grid *:col-start-1 *:row-start-1">
        {steps.map(({ title, question, content }, index) => (
          <FieldSet
            key={title}
            inert={index !== step}
            className={cn(
              "min-w-0 content-start gap-5",
              index !== step && (keepsSize ? "opacity-0 max-sm:hidden" : "hidden"),
              index === step &&
                step !== from && [
                  "animate-in duration-300 ease-out fade-in-0 motion-reduce:animate-none",
                  step < from ? "slide-in-from-left-4" : "slide-in-from-right-4",
                ]
            )}
          >
            <FieldLegend
              tabIndex={question ? -1 : undefined}
              className={cn("mb-4 outline-none", !question && "sr-only")}
            >
              {question ?? title}
            </FieldLegend>
            {content}
            {marksRequired ? <RequiredNote /> : null}
          </FieldSet>
        ))}
      </div>
      {notice}
    </FormDialog>
  )
}
