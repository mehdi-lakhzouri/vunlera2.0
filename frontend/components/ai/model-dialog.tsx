"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  AlignLeft,
  BookOpenCheck,
  ChevronDown,
  CircleDollarSign,
  Fingerprint,
  Maximize2,
  PenLine,
  Ruler,
} from "lucide-react"
import { z } from "zod"

import {
  CAPABILITIES,
  MODEL_TYPES,
  PROVIDERS,
  ProviderMark,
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
import { Badge } from "@/components/ui/badge"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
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
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  type CreateAiModel,
  type UpdateAiModel,
  useCreateAiModel,
  useUpdateAiModel,
} from "@/lib/api/ai"
import type { AiCapabilities, AiModel, AiProvider } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/** An optional whole number within the Python service's limits. */
const optionalInteger = (max: number) =>
  z
    .string()
    .trim()
    .refine((value) => value === "" || /^\d+$/.test(value), {
      message: "A whole number.",
    })
    .refine((value) => value === "" || (Number(value) >= 1 && Number(value) <= max), {
      message: `Between 1 and ${max.toLocaleString("en-US")}.`,
    })

const optionalPrice = z
  .string()
  .trim()
  .refine((value) => value === "" || /^\d+(\.\d{1,6})?$/.test(value), {
    message: "A price in USD, such as 0.25.",
  })
  .refine((value) => value === "" || Number(value) <= 10_000, {
    message: "At most 10,000.",
  })

const specifications = {
  description: z.string().trim().max(500, "At most 500 characters."),
  contextWindow: optionalInteger(100_000_000),
  maxOutputTokens: optionalInteger(100_000_000),
  inputCostPerMillion: optionalPrice,
  outputCostPerMillion: optionalPrice,
  capabilities: z.object({
    structuredOutputs: z.boolean(),
    toolCalling: z.boolean(),
    vision: z.boolean(),
    reasoning: z.boolean(),
  }),
  enabled: z.boolean(),
}

const schema = z.object({
  providerId: z.string().min(1, "Choose its provider."),
  modelType: z.enum(["CHAT", "EMBEDDING"]),
  modelIdentifier: z
    .string()
    .trim()
    .regex(
      /^[\w][\w.:/@-]{0,159}$/,
      "Letters, digits and . : / @ - _ only, as the provider writes it.",
    ),
  /** Empty: the identifier. */
  displayName: z.string().trim().max(120, "At most 120 characters."),
  ...specifications,
})

type Values = z.infer<typeof schema>

const NO_CAPABILITY: AiCapabilities = {
  structuredOutputs: false,
  toolCalling: false,
  vision: false,
  reasoning: false,
}

const numberOrUndefined = (value: string) =>
  value === "" ? undefined : Number(value)

/** The fields of the API that have one of their own in the form. */
const FIELDS = [
  "providerId",
  "modelType",
  "modelIdentifier",
  "displayName",
  "description",
  "contextWindow",
  "maxOutputTokens",
  "inputCostPerMillion",
  "outputCostPerMillion",
] as const satisfies readonly (keyof Values)[]

/**
 * Registers a model, or edits one. A well-known model needs only its provider
 * and identifier: the engine fills in its limits and prices from LiteLLM's
 * catalogue. Its provider, identifier and type never change afterwards.
 */
export function ModelDialog({
  model,
  providers,
  providerId,
  onClose,
}: {
  model?: AiModel
  providers: AiProvider[]
  /** Preselected, when coming from a new provider. */
  providerId?: string
  onClose: () => void
}) {
  const create = useCreateAiModel()
  const update = useUpdateAiModel()
  // Editing shows what is stored; creating leaves it to the catalogue.
  const [specify, setSpecify] = React.useState(!!model)
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      providerId: model?.providerId ?? providerId ?? providers[0]?.id ?? "",
      modelType: model?.modelType ?? "CHAT",
      modelIdentifier: model?.modelIdentifier ?? "",
      displayName: model?.displayName ?? "",
      description: model?.description ?? "",
      contextWindow: model ? String(model.contextWindow) : "",
      maxOutputTokens: model?.maxOutputTokens ? String(model.maxOutputTokens) : "",
      inputCostPerMillion: model ? String(model.inputCostPerMillion) : "",
      outputCostPerMillion: model ? String(model.outputCostPerMillion) : "",
      capabilities: model?.capabilities ?? NO_CAPABILITY,
      enabled: model?.enabled ?? true,
    },
  })
  const { control, formState } = form
  const [chosenProvider, modelType] = useWatch({
    control,
    name: ["providerId", "modelType"],
  })
  const provider = providers.find(({ id }) => id === chosenProvider)
  const embedding = modelType === "EMBEDDING"

  const submit = form.handleSubmit(async (values) => {
    const specified = {
      description: values.description || null,
      contextWindow: numberOrUndefined(values.contextWindow),
      maxOutputTokens: embedding
        ? undefined
        : numberOrUndefined(values.maxOutputTokens),
      inputCostPerMillion: numberOrUndefined(values.inputCostPerMillion),
      outputCostPerMillion: embedding
        ? undefined
        : numberOrUndefined(values.outputCostPerMillion),
      capabilities: values.capabilities,
    }
    try {
      if (model) {
        const body: UpdateAiModel = {
          displayName: values.displayName || model.modelIdentifier,
          enabled: values.enabled,
          ...specified,
        }
        await update.mutateAsync({ id: model.id, body })
      } else {
        const body: CreateAiModel = {
          providerId: values.providerId,
          modelType: values.modelType,
          modelIdentifier: values.modelIdentifier,
          displayName: values.displayName || values.modelIdentifier,
          enabled: values.enabled,
          ...(specify ? specified : { description: values.description || null }),
        }
        await create.mutateAsync(body)
      }
      onClose()
    } catch (error) {
      showErrors(error, form.setError, FIELDS)
      // A field the catalogue could not fill in is in the hidden part.
      if (FIELDS.slice(5).some((field) => form.getFieldState(field).invalid)) {
        setSpecify(true)
      }
    }
  })

  return (
    <FormDialog
      title={model ? `Edit ${model.displayName}` : "Add a model"}
      description={
        model
          ? "Its provider, identifier and type stay as they are."
          : "Name a model your provider offers. Well-known models need nothing else."
      }
      className="sm:max-w-2xl"
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton
          pending={formState.isSubmitting}
          disabled={!!model && !formState.isDirty}
        >
          {model ? "Save changes" : "Add model"}
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>

      {model && provider ? (
        <div className="flex items-center gap-3 rounded-2xl border bg-muted/30 p-3">
          <ProviderMark type={provider.providerType} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-mono text-sm">{model.modelIdentifier}</p>
            <p className="text-xs text-muted-foreground">{provider.name}</p>
          </div>
          <TypeBadge type={model.modelType} />
        </div>
      ) : (
        <>
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
            <FormField control={control} name="providerId" label="Provider">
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
                    <SelectValue placeholder="Choose a provider" />
                  </SelectTrigger>
                  <SelectContent>
                    {providers.map(({ id, name, providerType, enabled }) => (
                      <SelectItem key={id} value={id}>
                        <ProviderMark
                          type={providerType}
                          className="size-5 rounded-md text-[8px]"
                        />
                        {name}
                        {enabled ? null : (
                          <span className="text-muted-foreground"> · disabled</span>
                        )}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </FormField>

            <FormField control={control} name="modelType" label="Type">
              {({ value, onChange, ref, ...field }) => (
                <ToggleGroup
                  ref={ref}
                  id={field.id}
                  type="single"
                  variant="outline"
                  value={value as string}
                  onValueChange={(next) => next && onChange(next)}
                  aria-describedby={field["aria-describedby"]}
                  className="w-full *:h-10 *:flex-1"
                >
                  {(["CHAT", "EMBEDDING"] as const).map((type) => {
                    const { icon: Icon, label } = MODEL_TYPES[type]
                    return (
                      <ToggleGroupItem key={type} value={type}>
                        <Icon /> {label}
                      </ToggleGroupItem>
                    )
                  })}
                </ToggleGroup>
              )}
            </FormField>
          </div>
          <p className="-mt-3 text-xs text-muted-foreground">
            {MODEL_TYPES[modelType].description}
          </p>

          <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
            <TextField
              control={control}
              name="modelIdentifier"
              icon={Fingerprint}
              label="Identifier"
              description="Exactly as the provider names it."
              placeholder={provider ? PROVIDERS[provider.providerType].example : ""}
              className="font-mono"
              spellCheck={false}
              autoComplete="off"
              autoFocus
            />
            <TextField
              control={control}
              name="displayName"
              icon={PenLine}
              label="Display name"
              description="Empty: the identifier."
              placeholder="Optional"
              maxLength={120}
              autoComplete="off"
            />
          </div>
        </>
      )}

      {model ? (
        <TextField
          control={control}
          name="displayName"
          icon={PenLine}
          label="Display name"
          maxLength={120}
          autoComplete="off"
        />
      ) : null}

      <Collapsible open={specify} onOpenChange={setSpecify}>
        <div className="rounded-2xl border">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center gap-3 rounded-2xl p-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
            >
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <BookOpenCheck className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  Limits, prices and capabilities
                </span>
                <span className="block text-xs text-muted-foreground">
                  {model
                    ? "As stored. Prices drive the budget."
                    : specify
                      ? "Left empty, a value comes from the catalogue."
                      : "Filled in from LiteLLM's catalogue for well-known models."}
                </span>
              </span>
              <ChevronDown
                className={cn(
                  "size-4 text-muted-foreground transition-transform",
                  specify && "rotate-180",
                )}
              />
            </button>
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-5 border-t p-4">
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <TextField
                control={control}
                name="contextWindow"
                icon={Ruler}
                label="Context window"
                description="Tokens it reads at most."
                inputMode="numeric"
                placeholder="200000"
              />
              {embedding ? null : (
                <TextField
                  control={control}
                  name="maxOutputTokens"
                  icon={Maximize2}
                  label="Maximum output"
                  description="Tokens it writes at most."
                  inputMode="numeric"
                  placeholder="64000"
                />
              )}
              <TextField
                control={control}
                name="inputCostPerMillion"
                icon={CircleDollarSign}
                label="Input price"
                description="USD per million tokens read."
                inputMode="decimal"
                placeholder="1.00"
              />
              {embedding ? null : (
                <TextField
                  control={control}
                  name="outputCostPerMillion"
                  icon={CircleDollarSign}
                  label="Output price"
                  description="USD per million tokens written."
                  inputMode="decimal"
                  placeholder="5.00"
                />
              )}
            </div>

            {embedding ? null : (
              <FormField control={control} name="capabilities" label="Capabilities">
                {({ value, onChange }) => {
                  const capabilities = value as AiCapabilities
                  return (
                    <div className="grid gap-2 sm:grid-cols-2">
                      {CAPABILITIES.map(({ key, label, icon: Icon, description }) => {
                        const id = `capability-${key}`
                        return (
                          <FieldLabel key={key} htmlFor={id}>
                            <Field orientation="horizontal">
                              <Checkbox
                                id={id}
                                checked={capabilities[key]}
                                onCheckedChange={(checked) =>
                                  onChange({ ...capabilities, [key]: checked === true })
                                }
                              />
                              <FieldContent>
                                <FieldTitle>
                                  <Icon className="size-3.5 text-muted-foreground" />
                                  {label}
                                </FieldTitle>
                                <FieldDescription className="text-xs">
                                  {description}
                                </FieldDescription>
                              </FieldContent>
                            </Field>
                          </FieldLabel>
                        )
                      })}
                    </div>
                  )
                }}
              </FormField>
            )}
          </CollapsibleContent>
        </div>
      </Collapsible>

      <TextareaField
        control={control}
        name="description"
        icon={AlignLeft}
        label="Notes (optional)"
        placeholder="Why this model, its quotas, who pays for it"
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
                  Off: profiles that use it switch to their fallback.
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

      {!model && !provider ? (
        <p className="text-xs text-muted-foreground">
          Add a provider first: a model always belongs to one.
        </p>
      ) : null}
      {!model && provider && !provider.enabled ? (
        <p className="text-xs text-muted-foreground">
          This provider is disabled: the model will not answer until it is
          enabled again.
        </p>
      ) : null}
    </FormDialog>
  )
}

export function TypeBadge({ type }: { type: AiModel["modelType"] }) {
  const { icon: Icon, label } = MODEL_TYPES[type]
  return (
    <Badge variant="secondary" className="font-normal">
      <Icon /> {label}
    </Badge>
  )
}

