"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlignLeft,
  Globe,
  Layers,
  Link2,
  PenLine,
  ShieldAlert,
  SlidersHorizontal,
  SquareDashedMousePointer,
} from "lucide-react"

import {
  FormAlert,
  FormField,
  SelectField,
  showErrors,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { InfoTip } from "@/components/shared/info-tip"
import { ScopeRules } from "@/components/targets/scope-rules"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { isApiError } from "@/lib/api/errors"
import type { Target } from "@/lib/api/models"
import { readAddress } from "@/lib/target-scope"
import {
  ENVIRONMENTS,
  targetSchema,
  toTargetBody,
  toTargetValues,
  type TargetValues,
} from "@/lib/target-values"
import { humanize } from "@/lib/utils"

const SCOPE_MODES = {
  ADDRESS: {
    icon: Link2,
    label: "This address and below",
    hint: "The safest choice. You can widen it later.",
  },
  CUSTOM: {
    icon: SlidersHorizontal,
    label: "Include and exclude rules",
    hint: "Choose what to test and what to leave out.",
  },
} as const

/** What someone approves: changing it withdraws the approval. */
const APPROVED_FIELDS = [
  "baseUrl",
  "environment",
  "scopeMode",
  "otherOrigins",
  "includePaths",
  "excludePaths",
] as const satisfies readonly (keyof TargetValues)[]

/** The names of the API's fields in this form. */
const FIELD_OF_API = {
  "scope.allowedOrigins": "otherOrigins",
  "scope.includePaths": "includePaths",
  "scope.excludePaths": "excludePaths",
} as const

/** Creates or edits a target. Nothing is sent to its address. */
export function TargetForm({
  target,
  title,
  description,
  submitLabel,
  onSubmit,
  onClose,
}: {
  target?: Target
  title: string
  description: string
  submitLabel: string
  onSubmit: (body: ReturnType<typeof toTargetBody>) => Promise<unknown>
  onClose: () => void
}) {
  const form = useForm<TargetValues>({
    resolver: zodResolver(targetSchema),
    defaultValues: toTargetValues(target),
  })
  const { control, formState } = form
  const [baseUrl, scopeMode, otherOrigins, includePaths, excludePaths] = useWatch({
    control,
    name: [
      "baseUrl",
      "scopeMode",
      "otherOrigins",
      "includePaths",
      "excludePaths",
    ],
  })
  /** A rule that was typed but refused: saving without it could open too much. */
  const [typed, setTyped] = React.useState("")
  const address = readAddress(baseUrl.trim())
  const withdraws =
    target?.scopeStatus === "APPROVED" &&
    APPROVED_FIELDS.some((field) => formState.dirtyFields[field])

  const submit = form.handleSubmit(async (values) => {
    if (values.scopeMode === "CUSTOM" && typed.trim()) {
      form.setError("includePaths", {
        message: `Correct or clear “${typed.trim()}” in the rules first.`,
      })
      return
    }
    try {
      await onSubmit(toTargetBody(values))
      onClose()
    } catch (error) {
      if (isApiError(error, "TARGET_ALREADY_EXISTS")) {
        const { field } = error.extra.details as { field: "name" | "baseUrl" }
        form.setError(field, { message: error.message }, { shouldFocus: true })
        return
      }
      showErrors(
        error,
        form.setError,
        ["name", "baseUrl", "environment", "description"],
        FIELD_OF_API,
      )
    }
  })

  return (
    <FormDialog
      title={title}
      description={description}
      className="sm:max-w-2xl"
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton
          pending={formState.isSubmitting}
          disabled={!!target && !formState.isDirty}
        >
          {submitLabel}
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>

      <div className="grid gap-5 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <TextField
          control={control}
          name="name"
          icon={PenLine}
          label="Name"
          placeholder="Online shop"
          maxLength={150}
          autoComplete="off"
          autoFocus
        />
        <SelectField
          control={control}
          name="environment"
          icon={Layers}
          label="Environment"
          options={ENVIRONMENTS.map((value) => ({
            value,
            label: humanize(value),
          }))}
        />
      </div>
      <TextField
        control={control}
        name="baseUrl"
        icon={Globe}
        label="Address"
        description="Where the application starts. Vunlera records it and does not call it."
        placeholder="https://shop.example.com"
        inputMode="url"
        spellCheck={false}
        autoComplete="off"
        className="font-mono text-sm"
      />
      <TextareaField
        control={control}
        name="description"
        icon={AlignLeft}
        label="Description (optional)"
        placeholder="What it does, who runs it, when to avoid testing"
        maxLength={5000}
      />

      <FormField
        control={control}
        name="scopeMode"
        icon={SquareDashedMousePointer}
        label="Scope"
        info={
          <InfoTip label="About the scope">
            The scope is the limit of every test. The project&apos;s owner or an
            administrator approves it before anything runs.
          </InfoTip>
        }
      >
        {({ value, onChange, ...field }) => (
          <RadioGroup
            {...field}
            aria-label="Scope"
            value={value as string}
            onValueChange={(next) => {
              onChange(next)
              setTyped("")
              if (next === "CUSTOM" && form.getValues("includePaths").length === 0) {
                form.setValue("includePaths", [address?.path ?? "/"], {
                  shouldDirty: true,
                })
              }
            }}
            className="gap-2 sm:grid-cols-2"
          >
            {(["ADDRESS", "CUSTOM"] as const).map((mode) => {
              const { icon: Icon, label, hint } = SCOPE_MODES[mode]
              const id = `${field.id}-${mode}`
              return (
                <FieldLabel key={mode} htmlFor={id}>
                  <Field orientation="horizontal" className="p-3!">
                    <FieldContent>
                      <FieldTitle id={`${id}-title`}>
                        <Icon
                          className="size-3.5 text-muted-foreground"
                          aria-hidden="true"
                        />
                        {label}
                      </FieldTitle>
                      <FieldDescription id={`${id}-hint`} className="text-xs">
                        {hint}
                      </FieldDescription>
                    </FieldContent>
                    <RadioGroupItem
                      id={id}
                      value={mode}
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

      {scopeMode === "CUSTOM" ? (
        <div className="space-y-2">
          <ScopeRules
            scope={{
              allowedOrigins: address
                ? [address.origin, ...otherOrigins]
                : otherOrigins,
              includePaths,
              excludePaths,
            }}
            baseOrigin={address?.origin}
            onChange={(scope) => {
              const options = {
                shouldDirty: true,
                shouldValidate: formState.isSubmitted,
              }
              form.setValue(
                "otherOrigins",
                scope.allowedOrigins.filter((origin) => origin !== address?.origin),
                options,
              )
              form.setValue("excludePaths", scope.excludePaths, options)
              form.setValue("includePaths", scope.includePaths, options)
            }}
            onTyping={setTyped}
          />
          <FieldError
            errors={[
              formState.errors.otherOrigins,
              formState.errors.includePaths,
              formState.errors.excludePaths,
            ]}
          />
        </div>
      ) : null}

      {withdraws ? (
        <Alert className="border-yellow-500/40 bg-yellow-500/10">
          <ShieldAlert />
          <AlertTitle>The scope will need a new approval</AlertTitle>
          <AlertDescription>
            You changed what was approved. Saving withdraws the approval and asks
            for another one.
          </AlertDescription>
        </Alert>
      ) : null}
    </FormDialog>
  )
}
