"use client"

import * as React from "react"
import { flushSync } from "react-dom"
import type { FieldValues, Path, UseFormReturn } from "react-hook-form"
import { Check, type LucideIcon } from "lucide-react"

import { RequiredNote } from "@/components/forms/fields"
import { Button } from "@/components/ui/button"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { Progress } from "@/components/ui/progress"
import { cn } from "@/lib/utils"

/* A form in several steps, in a dialog or on a page. */

export interface FormStep<T extends FieldValues> {
  title: string
  icon: LucideIcon
  /** What the step asks, shown above it. */
  question?: string
  /** Checked before the next step, and where a refused value is shown. */
  fields: readonly Path<T>[]
  content: React.ReactNode
}

/** Where the user is, and how they move. */
export function useSteps<T extends FieldValues>(
  form: UseFormReturn<T>,
  steps: readonly FormStep<T>[],
  /** Something new goes through every step, one valid step after the other. */
  isNew: boolean,
) {
  const [{ step, from }, setPosition] = React.useState({ step: 0, from: 0 })
  const panels = React.useRef<HTMLDivElement>(null)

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
    [form],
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

  return {
    step,
    from,
    panels,
    isLast: step === steps.length - 1,
    goTo,
    goToMistake,
    move,
  }
}

type Position = Pick<ReturnType<typeof useSteps>, "step" | "from" | "panels">

/** The steps, the ones that are done and the one that is open. */
export function StepsNav<T extends FieldValues>({
  steps,
  step,
  onMove,
}: {
  steps: readonly FormStep<T>[]
  step: number
  onMove: (step: number) => void
}) {
  return (
    <div className="@container">
      <ol className="-mx-1 flex items-center gap-1.5 sm:-mr-2.5 @lg:gap-3" aria-label="Steps">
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
                  onClick={() => onMove(index)}
                  className={cn(
                    "h-auto p-1 sm:pr-2.5",
                    !current && "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full bg-muted transition-colors duration-300",
                      current && "bg-primary/15 text-primary",
                      done && "bg-primary text-primary-foreground",
                    )}
                  >
                    {done ? (
                      <Check className="animate-in duration-300 zoom-in-50 motion-reduce:animate-none" />
                    ) : (
                      <Icon />
                    )}
                  </span>
                  <span
                    className={cn(
                      !current && "max-sm:sr-only",
                      !current && steps.length > 4 && "@max-3xl:sr-only",
                      // On a phone, a long path has no room for any name.
                      steps.length > 4 && "@max-md:sr-only",
                    )}
                  >
                    {title}
                  </span>
                  {done ? <span className="sr-only">, done</span> : null}
                </Button>
              </li>
            </React.Fragment>
          )
        })}
      </ol>
    </div>
  )
}

/** Every step stays mounted, so that none forgets what it holds. */
export function StepPanels<T extends FieldValues>({
  steps,
  position: { step, from, panels },
  keepsSize = false,
  marksRequired = false,
}: {
  steps: readonly FormStep<T>[]
  position: Position
  /** For steps of a similar length: as high as the longest. */
  keepsSize?: boolean
  /** The fields say their `need`: explains the mark under each step. */
  marksRequired?: boolean
}) {
  // Steps that keep the size share one cell. Not on a phone, where a short one
  // would scroll through the height of the longest.
  return (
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
              ],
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
  )
}
