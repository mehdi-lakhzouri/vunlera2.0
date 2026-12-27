"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlignLeft,
  Brain,
  LifeBuoy,
  Maximize2,
  RefreshCw,
  Repeat,
  Star,
  Thermometer,
  Timer,
} from "lucide-react"
import { z } from "zod"

import {
  PROFILES,
  ProviderMark,
  THINKING,
  THINKING_MODES,
  formatPrice,
} from "@/components/ai/ai-meta"
import {
  FormAlert,
  FormField,
  showErrors,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { InfoTip } from "@/components/shared/info-tip"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { usePutAiProfile } from "@/lib/api/ai"
import { isApiError } from "@/lib/api/errors"
import type {
  AiModel,
  AiProfile,
  AiProfileName,
  AiProvider,
} from "@/lib/api/models"

const NONE = "none"

const schema = z.object({
  primaryModelId: z.string().min(1, "Choose the model that answers."),
  fallbackModelId: z.string(),
  /** Null: the model's own default. */
  temperature: z.number().min(0).max(2).nullable(),
  maxOutputTokens: z.string().trim(),
  thinkingMode: z.enum(THINKING_MODES),
  timeoutSeconds: z
    .string()
    .trim()
    .refine((value) => /^\d+$/.test(value) && +value >= 1 && +value <= 300, {
      message: "Between 1 and 300 seconds.",
    }),
  maxRetries: z.number().int().min(0).max(5),
  description: z.string().trim().max(500, "At most 500 characters."),
  enabled: z.boolean(),
})

type Values = z.infer<typeof schema>

const FIELDS = [
  "primaryModelId",
  "fallbackModelId",
  "temperature",
  "maxOutputTokens",
  "thinkingMode",
  "timeoutSeconds",
  "maxRetries",
  "description",
] as const satisfies readonly (keyof Values)[]

/**
 * Chooses the model behind one kind of task, and how it is called. Every save
 * is a new version: two administrators cannot overwrite each other.
 */
export function ProfileDialog({
  name,
  profile,
  models,
  providers,
  onClose,
}: {
  name: AiProfileName
  /** Undefined until it is configured for the first time. */
  profile?: AiProfile
  models: AiModel[]
  providers: AiProvider[]
  onClose: () => void
}) {
  const { label, modelType, description } = PROFILES[name]
  const embedding = modelType === "EMBEDDING"
  const put = usePutAiProfile()
  // Embeddings and chats never mix: a profile needs models of its type.
  const candidates = models.filter((model) => model.modelType === modelType)
  const [conflict, setConflict] = React.useState(false)

  const form = useForm<Values>({
    resolver: zodResolver(
      schema.superRefine((values, context) => {
        const tokens = values.maxOutputTokens
        if (!embedding && !/^\d+$/.test(tokens)) {
          context.addIssue({
            code: "custom",
            path: ["maxOutputTokens"],
            message: "How many tokens it may write, at most.",
          })
        }
        if (values.fallbackModelId === values.primaryModelId) {
          context.addIssue({
            code: "custom",
            path: ["fallbackModelId"],
            message: "Choose another model, or none.",
          })
        }
      }),
    ),
    defaultValues: {
      primaryModelId: profile?.primaryModelId ?? candidates[0]?.id ?? "",
      fallbackModelId: profile?.fallbackModelId ?? NONE,
      temperature: profile?.temperature ?? null,
      maxOutputTokens: profile?.maxOutputTokens
        ? String(profile.maxOutputTokens)
        : embedding
          ? ""
          : "2048",
      thinkingMode: profile?.thinkingMode ?? "DEFAULT",
      timeoutSeconds: String(profile?.timeoutSeconds ?? 60),
      maxRetries: profile?.maxRetries ?? 2,
      description: profile?.description ?? "",
      enabled: profile?.enabled ?? true,
    },
  })
  const { control, formState } = form
  const primaryId = useWatch({ control, name: "primaryModelId" })
  const primary = candidates.find(({ id }) => id === primaryId)
  const thinkingMode = useWatch({ control, name: "thinkingMode" })

  const submit = form.handleSubmit(async (values) => {
    setConflict(false)
    try {
      await put.mutateAsync({
        name,
        body: {
          version: profile?.version ?? 0,
          primaryModelId: values.primaryModelId,
          fallbackModelId:
            embedding || values.fallbackModelId === NONE
              ? null
              : values.fallbackModelId,
          temperature: embedding ? null : values.temperature,
          maxOutputTokens: embedding ? null : Number(values.maxOutputTokens),
          thinkingMode: embedding ? "DEFAULT" : values.thinkingMode,
          timeoutSeconds: Number(values.timeoutSeconds),
          maxRetries: values.maxRetries,
          description: values.description || null,
          enabled: values.enabled,
        },
      })
      onClose()
    } catch (error) {
      if (isApiError(error, "CONFLICT")) setConflict(true)
      else showErrors(error, form.setError, FIELDS)
    }
  })

  return (
    <FormDialog
      title={`${label} profile`}
      description={description}
      className="sm:max-w-2xl"
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton
          pending={formState.isSubmitting}
          disabled={candidates.length === 0 || conflict}
        >
          {profile ? `Save version ${profile.version + 1}` : "Save profile"}
        </SubmitButton>
      }
    >
      {conflict ? (
        <Alert variant="destructive" className="border-destructive/40">
          <RefreshCw />
          <AlertTitle>Someone changed this profile meanwhile</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            Close this window to see their version, then make your change again.
            <Button type="button" size="sm" variant="outline" onClick={onClose}>
              Close
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>

      {candidates.length === 0 ? (
        <Alert>
          <Star />
          <AlertTitle>No {modelType.toLowerCase()} model yet</AlertTitle>
          <AlertDescription>
            Add one in Models first: this profile needs a model of that type.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
        <ModelSelect
          control={control}
          name="primaryModelId"
          icon={Star}
          label="Primary model"
          description={
            primary
              ? `Reads ${primary.contextWindow.toLocaleString("en-US")} tokens · ${formatPrice(primary.inputCostPerMillion)} in / ${formatPrice(primary.outputCostPerMillion)} out per million`
              : "The model that answers."
          }
          models={candidates}
          providers={providers}
        />
        {embedding ? (
          <div className="rounded-2xl border border-dashed p-4 text-xs text-muted-foreground">
            <p className="flex items-center gap-1.5 font-medium text-foreground">
              <LifeBuoy className="size-3.5" /> No fallback
            </p>
            Vectors of two models cannot be compared: a search would return
            wrong results. Embeddings fail rather than change model.
          </div>
        ) : (
          <ModelSelect
            control={control}
            name="fallbackModelId"
            icon={LifeBuoy}
            label="Fallback model"
            description="Answers when the primary fails, if Policy allows it."
            models={candidates.filter(({ id }) => id !== primaryId)}
            providers={providers}
            none="No fallback"
          />
        )}
      </div>

      {embedding ? null : (
        <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
          <FormField
            control={control}
            name="temperature"
            icon={Thermometer}
            label="Temperature"
            info={
              <InfoTip label="About temperature">
                Low values give the same answer to the same question: what a
                security verdict needs. Some reasoning models accept only their
                default.
              </InfoTip>
            }
          >
            {({ value, onChange, ...field }) => {
              const temperature = value as number | null
              return (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <label
                      htmlFor={`${field.id}-default`}
                      className="text-xs text-muted-foreground"
                    >
                      The model&apos;s default
                    </label>
                    <Switch
                      id={`${field.id}-default`}
                      size="sm"
                      checked={temperature === null}
                      onCheckedChange={(useDefault) =>
                        onChange(useDefault ? null : 0.2)
                      }
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <Slider
                      id={field.id}
                      aria-label="Temperature"
                      aria-describedby={field["aria-describedby"]}
                      min={0}
                      max={2}
                      step={0.1}
                      disabled={temperature === null}
                      value={[temperature ?? 0]}
                      onValueChange={([next]) => onChange(next)}
                    />
                    <span className="w-8 text-right font-mono text-sm tabular-nums">
                      {temperature === null ? "—" : temperature.toFixed(1)}
                    </span>
                  </div>
                </div>
              )
            }}
          </FormField>
          <TextField
            control={control}
            name="maxOutputTokens"
            icon={Maximize2}
            label="Maximum output"
            description={
              primary?.maxOutputTokens
                ? `Tokens per answer. ${primary.displayName} allows ${primary.maxOutputTokens.toLocaleString("en-US")}.`
                : "Tokens per answer."
            }
            inputMode="numeric"
          />
          <FormField
            control={control}
            name="thinkingMode"
            icon={Brain}
            label="Thinking"
            className="sm:col-span-2"
            description={THINKING[thinkingMode].help}
            info={
              <InfoTip label="About thinking">
                Some models reason before they answer. It helps with hard
                questions, but takes time, and its tokens count in the maximum
                output and in the cost. What the model thinks is never kept.
              </InfoTip>
            }
          >
            {({ value, onChange, ref, ...field }) => (
              <ToggleGroup
                ref={ref}
                id={field.id}
                type="single"
                variant="outline"
                aria-label="Thinking"
                value={value as string}
                onValueChange={(next) => next && onChange(next)}
                aria-describedby={field["aria-describedby"]}
                aria-invalid={field["aria-invalid"]}
                className="w-full *:h-10 *:flex-1"
              >
                {THINKING_MODES.map((mode) => (
                  <ToggleGroupItem key={mode} value={mode}>
                    {THINKING[mode].label}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            )}
          </FormField>
        </div>
      )}

      <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
        <TextField
          control={control}
          name="timeoutSeconds"
          icon={Timer}
          label="Timeout"
          description="Seconds before one attempt is given up."
          inputMode="numeric"
        />
        <FormField
          control={control}
          name="maxRetries"
          icon={Repeat}
          label="Retries"
          description="After a timeout or a provider error."
        >
          {({ value, onChange, ref, ...field }) => (
            <ToggleGroup
              ref={ref}
              id={field.id}
              type="single"
              variant="outline"
              value={String(value)}
              onValueChange={(next) => next && onChange(Number(next))}
              aria-describedby={field["aria-describedby"]}
              className="w-full *:h-10 *:flex-1"
            >
              {[0, 1, 2, 3, 4, 5].map((count) => (
                <ToggleGroupItem
                  key={count}
                  value={String(count)}
                  aria-label={`${count} retries`}
                >
                  {count}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        </FormField>
      </div>

      <TextareaField
        control={control}
        name="description"
        icon={AlignLeft}
        label="Notes (optional)"
        placeholder="Why these models and settings"
        rows={2}
        maxLength={500}
      />

      <FormField control={control} name="enabled" label="Availability">
        {({ value, onChange, ...field }) => (
          <FieldLabel htmlFor={field.id}>
            <Field orientation="horizontal">
              <FieldContent>
                <FieldTitle>Enabled</FieldTitle>
                <FieldDescription>
                  Off: tasks that need this profile stop, with a clear error.
                </FieldDescription>
              </FieldContent>
              <Switch
                id={field.id}
                ref={field.ref}
                onBlur={field.onBlur}
                checked={value as boolean}
                onCheckedChange={onChange}
              />
            </Field>
          </FieldLabel>
        )}
      </FormField>
    </FormDialog>
  )
}

/** Models grouped by provider, as an administrator thinks of them. */
function ModelSelect({
  control,
  name,
  icon,
  label,
  description,
  models,
  providers,
  none,
}: {
  control: ReturnType<typeof useForm<Values>>["control"]
  name: "primaryModelId" | "fallbackModelId"
  icon: React.ComponentProps<typeof FormField>["icon"]
  label: string
  description: string
  models: AiModel[]
  providers: AiProvider[]
  /** Label of the empty choice, when there is one. */
  none?: string
}) {
  const groups = providers
    .map((provider) => ({
      provider,
      models: models.filter(({ providerId }) => providerId === provider.id),
    }))
    .filter((group) => group.models.length > 0)

  return (
    <FormField
      control={control}
      name={name}
      icon={icon}
      label={label}
      description={description}
    >
      {({ value, onChange, onBlur, ref, ...field }) => (
        <Select value={value as string} onValueChange={onChange}>
          <SelectTrigger
            ref={ref}
            onBlur={onBlur}
            id={field.id}
            aria-invalid={field["aria-invalid"]}
            aria-describedby={field["aria-describedby"]}
            className="w-full data-[size=default]:h-10"
          >
            <SelectValue placeholder="Choose a model" />
          </SelectTrigger>
          <SelectContent>
            {none ? <SelectItem value={NONE}>{none}</SelectItem> : null}
            {groups.map(({ provider, models }) => (
              <SelectGroup key={provider.id}>
                <SelectLabel className="flex items-center gap-2">
                  <ProviderMark
                    type={provider.providerType}
                    className="size-4 rounded-md text-[7px]"
                  />
                  {provider.name}
                </SelectLabel>
                {models.map((model) => (
                  <SelectItem key={model.id} value={model.id}>
                    {model.displayName}
                    {model.enabled && provider.enabled ? null : (
                      <span className="text-muted-foreground"> · disabled</span>
                    )}
                  </SelectItem>
                ))}
              </SelectGroup>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  )
}
