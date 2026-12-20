"use client"

import * as React from "react"
import { flushSync } from "react-dom"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlignLeft,
  ArrowLeft,
  ArrowRight,
  CalendarRange,
  Check,
  CircleDot,
  Eye,
  FileCheck,
  Flag,
  FolderOpen,
  Lock,
  PenLine,
  ShieldCheck,
  Tags,
  UserRound,
  Users,
} from "lucide-react"
import { z } from "zod"

import {
  FormAlert,
  FormField,
  SelectField,
  showErrors,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { PeriodPicker } from "@/components/forms/period-picker"
import { OwnerPicker, type Option } from "@/components/forms/search-select"
import { FormDialog } from "@/components/shared/form-dialog"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
  FieldTitle,
} from "@/components/ui/field"
import { Progress } from "@/components/ui/progress"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import type { Project } from "@/lib/api/models"
import {
  EDITABLE_STATUSES,
  type Period,
  PRIORITIES,
  projectSchema,
  toProjectBody,
  toProjectValues,
  VISIBILITIES,
} from "@/lib/project-values"
import { cn, humanize } from "@/lib/utils"

const formSchema = projectSchema.extend({
  owner: z.custom<Option | null>(),
})

type FormValues = z.infer<typeof formSchema>

const STEPS = [
  { title: "Project", icon: FolderOpen },
  { title: "Engagement", icon: ShieldCheck },
] as const

const FIRST_STEP_FIELDS = [
  "name",
  "description",
  "status",
  "priority",
  "visibility",
] as const satisfies readonly (keyof FormValues)[]

/** The API knows the testing period as two dates. */
const FIELD_OF_API = {
  engagementStartsAt: "period",
  engagementEndsAt: "period",
} as const

const VISIBILITY = {
  PRIVATE: { icon: Lock, hint: "Only its team knows that it exists." },
  INTERNAL: { icon: Users, hint: "Everyone sees its name and status." },
} as const

const options = (values: readonly string[]) =>
  values.map((value) => ({ value, label: humanize(value) }))

/**
 * Creates or edits a project in two steps. A new project goes through both; an
 * existing one is saved from either.
 */
export function ProjectForm({
  project,
  title,
  description,
  submitLabel,
  onSubmit,
  onClose,
}: {
  project?: Project
  title: string
  description: string
  submitLabel: string
  onSubmit: (
    body: ReturnType<typeof toProjectBody> & { ownerId?: string }
  ) => Promise<unknown>
  onClose: () => void
}) {
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { ...toProjectValues(project), owner: null },
  })
  const { control, formState } = form
  const [{ step, moved }, setPosition] = React.useState({
    step: 0,
    moved: false,
  })
  const panels = React.useRef<HTMLDivElement>(null)
  const mustContinue = !project && step === 0

  const goTo = (next: number) => {
    if (next === step) return
    flushSync(() => setPosition({ step: next, moved: true }))
    const panel = panels.current?.children[next]
    const target =
      panel?.querySelector<HTMLElement>("[aria-invalid=true]") ??
      panel?.querySelector<HTMLElement>("input, button")
    target?.focus()
  }

  /** A mistake may be in the step that is not on screen. */
  const goToMistake = (isWrong: (field: keyof FormValues) => boolean) =>
    goTo(FIRST_STEP_FIELDS.some(isWrong) ? 0 : 1)

  const submit: React.FormEventHandler = (event) =>
    void form.handleSubmit(
      async ({ owner, ...values }) => {
        if (mustContinue) return goTo(1)
        try {
          await onSubmit({
            ...toProjectBody(values),
            ...(owner && { ownerId: owner.id }),
          })
          onClose()
        } catch (error) {
          showErrors(
            error,
            form.setError,
            ["name", "description", "tags", "authorizationReference"],
            FIELD_OF_API
          )
          const isWrong = (field: keyof FormValues) =>
            form.getFieldState(field).invalid
          if ((Object.keys(values) as (keyof FormValues)[]).some(isWrong)) {
            goToMistake(isWrong)
          }
        }
      },
      (errors) => goToMistake((field) => field in errors)
    )(event)

  const panel = (index: number) =>
    cn(
      "min-w-0 gap-5",
      index !== step && "opacity-0",
      index === step &&
        moved && [
          "animate-in duration-300 ease-out fade-in-0 motion-reduce:animate-none",
          index === 0 ? "slide-in-from-left-4" : "slide-in-from-right-4",
        ]
    )

  return (
    <FormDialog
      title={title}
      description={description}
      className="sm:max-w-xl"
      onSubmit={submit}
      onCancel={onClose}
      back={
        step === 1 ? (
          <Button type="button" variant="ghost" onClick={() => goTo(0)}>
            <ArrowLeft data-icon="inline-start" />
            Back
          </Button>
        ) : null
      }
      submit={
        mustContinue ? (
          <Button key="next" type="submit">
            Next
            <ArrowRight data-icon="inline-end" />
          </Button>
        ) : (
          <>
            {step === 0 ? (
              <Button type="button" variant="outline" onClick={() => goTo(1)}>
                Next
                <ArrowRight data-icon="inline-end" />
              </Button>
            ) : null}
            <SubmitButton
              key="submit"
              pending={formState.isSubmitting}
              disabled={!!project && !formState.isDirty}
              // The second half of a double click on "Next".
              onClick={(event) => {
                if (event.detail > 1) event.preventDefault()
              }}
            >
              {submitLabel}
            </SubmitButton>
          </>
        )
      }
    >
      <ol className="-mr-2.5 -ml-1 flex items-center gap-3" aria-label="Steps">
        {STEPS.map(({ title, icon: Icon }, index) => {
          const done = index < step
          const current = index === step
          return (
            <React.Fragment key={title}>
              {index > 0 ? (
                <li aria-hidden="true" className="flex-1">
                  <Progress
                    value={step * 100}
                    className="h-0.5 *:duration-300 *:motion-reduce:transition-none"
                  />
                </li>
              ) : null}
              <li>
                <Button
                  type={mustContinue && !current ? "submit" : "button"}
                  variant="ghost"
                  aria-current={current ? "step" : undefined}
                  onClick={mustContinue ? undefined : () => goTo(index)}
                  className={cn(
                    "h-auto p-1 pr-2.5",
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
                  {title}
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
      {/* Both steps share one cell: the dialog keeps its size between them. */}
      <div ref={panels} className="grid *:col-start-1 *:row-start-1">
        <FieldSet inert={step !== 0} className={panel(0)}>
          <FieldLegend className="sr-only">Project</FieldLegend>
          <TextField
            control={control}
            name="name"
            icon={PenLine}
            label="Name"
            placeholder="Acme web application"
            maxLength={150}
            autoFocus
          />
          <TextareaField
            control={control}
            name="description"
            icon={AlignLeft}
            label="Description (optional)"
            placeholder="Scope, constraints, contacts"
            className="min-h-24"
            maxLength={5000}
          />
          <div className="grid grid-cols-2 gap-4">
            <SelectField
              control={control}
              name="status"
              icon={CircleDot}
              label="Status"
              options={options(EDITABLE_STATUSES)}
            />
            <SelectField
              control={control}
              name="priority"
              icon={Flag}
              label="Priority"
              options={options(PRIORITIES)}
            />
          </div>
          <FormField
            control={control}
            name="visibility"
            icon={Eye}
            label="Visibility"
          >
            {({ value, onChange, ...field }) => (
              <RadioGroup
                {...field}
                aria-label="Visibility"
                value={value as string}
                onValueChange={onChange}
                className="gap-2 sm:grid-cols-2"
              >
                {VISIBILITIES.map((visibility) => {
                  const { icon: Icon, hint } = VISIBILITY[visibility]
                  const id = `${field.id}-${visibility}`
                  return (
                    <FieldLabel key={visibility} htmlFor={id}>
                      <Field orientation="horizontal" className="p-3!">
                        <FieldContent>
                          <FieldTitle id={`${id}-title`}>
                            <Icon
                              className="size-3.5 text-muted-foreground"
                              aria-hidden="true"
                            />
                            {humanize(visibility)}
                          </FieldTitle>
                          <FieldDescription
                            id={`${id}-hint`}
                            className="text-xs"
                          >
                            {hint}
                          </FieldDescription>
                        </FieldContent>
                        <RadioGroupItem
                          id={id}
                          value={visibility}
                          aria-labelledby={`${id}-title`}
                          aria-describedby={`${id}-hint`}
                        />
                      </Field>
                    </FieldLabel>
                  )
                })}
              </RadioGroup>
            )}
          </FormField>
        </FieldSet>

        <FieldSet inert={step !== 1} className={panel(1)}>
          <FieldLegend className="sr-only">Engagement</FieldLegend>
          <FieldDescription>
            Everything here is optional. You can fill it in later.
          </FieldDescription>
          {project ? null : (
            <FormField
              control={control}
              name="owner"
              icon={UserRound}
              label="Owner"
              description="An administrator or a pentester. You, by default."
            >
              {(field) => (
                <OwnerPicker
                  {...field}
                  value={field.value as Option | null}
                  placeholder="You"
                  clearable
                />
              )}
            </FormField>
          )}
          <FormField
            control={control}
            name="period"
            icon={CalendarRange}
            label="Testing period"
          >
            {(field) => (
              <PeriodPicker {...field} value={field.value as Period | null} />
            )}
          </FormField>
          <TextField
            control={control}
            name="authorizationReference"
            icon={FileCheck}
            label="Authorization"
            description="The contract, order or signed letter that authorises the tests."
            placeholder="SOW-2027-014"
            maxLength={255}
          />
          <TextField
            control={control}
            name="tags"
            icon={Tags}
            label="Tags"
            description="Separated by commas."
            placeholder="web, api"
          />
        </FieldSet>
      </div>
    </FormDialog>
  )
}
