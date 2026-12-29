"use client"

import * as React from "react"
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldPath,
  type FieldValues,
} from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Globe,
  KeyRound,
  Loader2,
  LockKeyhole,
  PenLine,
  PlugZap,
  Timer,
  XCircle,
} from "lucide-react"
import { z } from "zod"

import {
  MODEL_TYPES,
  CLOUD_PROVIDERS,
  PROVIDERS,
  ProviderMark,
} from "@/components/ai/ai-meta"
import { OllamaSetup } from "@/components/ai/ollama-setup"
import { ProviderProgress } from "@/components/ai/provider-progress"
import {
  FormAlert,
  FormField,
  PasswordField,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Switch } from "@/components/ui/switch"
import {
  useCreateAiProvider,
  useTestAiProvider,
  useUpdateAiProvider,
} from "@/lib/api/ai"
import { errorMessage } from "@/lib/api/errors"
import type {
  AiCallError,
  AiModel,
  AiProvider,
  AiProviderTest,
} from "@/lib/api/models"
import { cn, returnFocusTo } from "@/lib/utils"

/** The Python service's limits. */
const apiKey = z
  .string()
  .trim()
  .min(8, "An API key has at least 8 characters.")
  .max(500, "At most 500 characters.")

const baseUrl = z
  .string()
  .trim()
  .max(500, "At most 500 characters.")
  // The engine also takes http://localhost outside production, for a local gateway.
  .refine(
    (value) =>
      value === "" ||
      /^(https:\/\/[^\s/?#]+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)/.test(value),
    { message: "An https:// address, without query or fragment." },
  )

const name = z
  .string()
  .trim()
  .min(1, "Give it a name.")
  .max(80, "At most 80 characters.")

const createSchema = z.object({
  providerType: z.enum([...CLOUD_PROVIDERS, "OLLAMA"]),
  name,
  apiKey,
  baseUrl,
  enabled: z.boolean(),
})

const PROVIDER_STEPS = [
  { label: "Provider", description: "Connect a cloud provider or a local model runtime." },
  {
    label: "Credentials",
    description: "Name this connection and enter your API key.",
  },
  {
    label: "Settings",
    description: "Set availability and use a custom address if needed.",
  },
] as const

const CREDENTIAL_FIELDS = ["name", "apiKey"] as const

/**
 * Registers a provider: the vendor first, then its key. The key goes to the
 * Python service, which encrypts it; it is never shown again.
 */
export function AddProviderDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void
  /** Offers the next step: a model of this provider. */
  onAdded: (provider: AiProvider) => void
}) {
  const create = useCreateAiProvider()
  const [step, setStep] = React.useState(0)
  const vendorGroupId = React.useId()
  const form = useForm({
    resolver: zodResolver(createSchema),
    defaultValues: {
      providerType: "OPENAI" as const,
      name: "",
      apiKey: "",
      baseUrl: "",
      enabled: true,
    },
  })
  const { control, formState } = form
  const providerType = useWatch({ control, name: "providerType" })
  const vendor = PROVIDERS[providerType]
  const isLastStep = step === PROVIDER_STEPS.length - 1

  const save = form.handleSubmit(
    async ({ baseUrl, ...values }) => {
      try {
        onAdded(await create.mutateAsync({ ...values, baseUrl: baseUrl || null }))
      } catch (error) {
        showErrors(error, form.setError, [...CREDENTIAL_FIELDS, "baseUrl"])
        if (CREDENTIAL_FIELDS.some((field) => form.getFieldState(field).invalid)) {
          setStep(1)
        }
      }
    },
    (errors) => {
      if (errors.providerType) setStep(0)
      else if (errors.name || errors.apiKey) setStep(1)
    },
  )

  const submit: React.FormEventHandler = async (event) => {
    event.preventDefault()
    if (formState.isSubmitting) return
    if (isLastStep) await save(event)
    else if (step === 0) setStep(1)
    else if (await form.trigger(CREDENTIAL_FIELDS, { shouldFocus: true })) {
      setStep(2)
    }
  }

  if (providerType === "OLLAMA" && step > 0) {
    return <OllamaSetup onBack={() => setStep(0)} onClose={onClose} />
  }

  return (
    <FormDialog
      title="Add an LLM provider"
      description={PROVIDER_STEPS[step].description}
      className={cn(
        "gap-4 sm:max-w-xl",
        "[&_[data-slot=dialog-footer]]:flex-row [&_[data-slot=dialog-footer]]:flex-wrap [&_[data-slot=dialog-footer]]:justify-end",
      )}
      onSubmit={submit}
      onCancel={onClose}
      back={
        step > 0 ? (
          <Button
            type="button"
            variant="ghost"
            disabled={formState.isSubmitting}
            onClick={() => setStep(step - 1)}
          >
            <ArrowLeft data-icon="inline-start" /> Back
          </Button>
        ) : null
      }
      submit={
        isLastStep ? (
          <SubmitButton key="add" pending={formState.isSubmitting}>
            Add provider
          </SubmitButton>
        ) : (
          <Button key="next" type="submit">
            Next <ArrowRight data-icon="inline-end" />
          </Button>
        )
      }
    >
      <FieldGroup>
        <ProviderProgress step={step + 1} label={PROVIDER_STEPS[step].label} />

        <FormAlert key={formState.submitCount}>
          {formState.errors.root?.message}
        </FormAlert>

        {step === 0 && (
          <Controller
            control={control}
            name="providerType"
            render={({ field: { value, onChange, ...field } }) => (
              <RadioGroup
                {...field}
                aria-label="Provider"
                value={value}
                onValueChange={(next) => {
                  onChange(next)
                  // The key and custom endpoint belong to the previous vendor.
                  form.resetField("apiKey")
                  form.resetField("baseUrl")
                  form.clearErrors("root")
                }}
                className="grid-cols-2 gap-2.5"
              >
                <h3 className="col-span-2 text-base font-semibold">Cloud providers</h3>
                {CLOUD_PROVIDERS.map((type) => {
                  const id = `${vendorGroupId}-${type}`
                  return (
                    <FieldLabel
                      key={type}
                      htmlFor={id}
                      className={cn(
                        "min-h-16 w-full cursor-pointer items-center gap-2 rounded-2xl border p-2",
                        "hover:bg-muted/50 has-data-checked:border-primary has-data-checked:bg-primary/5 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                        "sm:gap-3 sm:px-3",
                      )}
                    >
                      <ProviderMark type={type} className="size-8 sm:size-10" />
                      <span className="min-w-0 flex-1 font-medium">{PROVIDERS[type].label}</span>
                      <RadioGroupItem id={id} value={type} className="border-muted-foreground/40 bg-transparent" />
                    </FieldLabel>
                  )
                })}
                <h3 className="col-span-2 mt-2 border-t pt-4 text-base font-semibold">
                  Local models
                </h3>
                <FieldLabel
                  htmlFor={`${vendorGroupId}-OLLAMA`}
                  className="col-span-2 w-full cursor-pointer items-center gap-3 rounded-2xl border p-3 hover:bg-muted/50 has-data-checked:border-primary has-data-checked:bg-primary/5 has-focus-visible:ring-2 has-focus-visible:ring-ring"
                >
                  <ProviderMark type="OLLAMA" className="size-11" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">Ollama</span>
                    <span className="block text-sm font-normal text-muted-foreground">
                      Run models on your own machine or server.
                    </span>
                  </span>
                  <RadioGroupItem
                    id={`${vendorGroupId}-OLLAMA`}
                    value="OLLAMA"
                    className="border-muted-foreground/40 bg-transparent"
                  />
                </FieldLabel>
              </RadioGroup>
            )}
          />
        )}

        {step === 1 && (
          <>
            <TextField
              control={control}
              name="name"
              icon={PenLine}
              label="Name"
              placeholder={`${vendor.label} production`}
              maxLength={80}
              autoComplete="off"
            />
            <PasswordField
              control={control}
              name="apiKey"
              icon={KeyRound}
              label="API key"
              description={`${vendor.keyHint}. Create one on ${vendor.console}, with a spending limit.`}
              placeholder="Paste the key"
              autoComplete="off"
              spellCheck={false}
            />
            <p className="flex items-start gap-2 text-xs text-muted-foreground">
              <LockKeyhole aria-hidden="true" className="size-3.5 shrink-0" />
              Your key is encrypted and never shown after saving. Changing the
              address later requires entering the key again.
            </p>
          </>
        )}

        {isLastStep && (
          <>
            <BaseUrlInput control={control} />
            <EnabledField control={control} />
          </>
        )}
      </FieldGroup>
    </FormDialog>
  )
}

/** Hidden by default: almost everyone uses the vendor's own address. */
function BaseUrlField<T extends FieldValues>({
  control,
  initiallyOpen = false,
}: {
  control: Control<T>
  initiallyOpen?: boolean
}) {
  const [open, setOpen] = React.useState(initiallyOpen)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 text-muted-foreground"
        >
          <ChevronDown
            className={cn("transition-transform", open && "rotate-180")}
          />
          Custom address
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="pt-3">
        <BaseUrlInput control={control} />
      </CollapsibleContent>
    </Collapsible>
  )
}

function BaseUrlInput<T extends FieldValues>({ control }: { control: Control<T> }) {
  return (
    <TextField
      control={control}
      name={"baseUrl" as FieldPath<T>}
      icon={Globe}
      label="Custom address (optional)"
      description="Leave blank to use the vendor’s default address."
      placeholder="https://"
      inputMode="url"
      spellCheck={false}
    />
  )
}

export function EnabledField<T extends FieldValues>({
  control,
}: {
  control: Control<T>
}) {
  return (
    <FormField
      control={control}
      name={"enabled" as FieldPath<T>}
      label="Availability"
    >
      {({ value, onChange, ...field }) => (
        <FieldLabel htmlFor={field.id}>
          <Field orientation="horizontal">
            <FieldContent>
              <FieldTitle>Enabled</FieldTitle>
              <FieldDescription>
                Off: its models stop answering, and profiles use their fallback.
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
  )
}

const editSchema = z.object({
  name,
  apiKey: apiKey.or(z.literal("")),
  baseUrl,
  enabled: z.boolean(),
})

/**
 * Renames, disables or moves a provider. With `replaceKey`, the dialog is about
 * the key alone.
 */
export function EditProviderDialog({
  provider,
  replaceKey = false,
  onClose,
}: {
  provider: AiProvider
  replaceKey?: boolean
  onClose: () => void
}) {
  const update = useUpdateAiProvider()
  const form = useForm({
    resolver: zodResolver(
      editSchema.superRefine(({ apiKey, baseUrl }, context) => {
        const missing = (message: string) =>
          context.addIssue({ code: "custom", path: ["apiKey"], message })
        if (replaceKey && !apiKey) missing("Paste the new key.")
        // The stored key must not follow the provider to another address.
        else if ((baseUrl || null) !== provider.baseUrl && !apiKey) {
          missing("Enter the key again to change the address.")
        }
      }),
    ),
    defaultValues: {
      name: provider.name,
      apiKey: "",
      baseUrl: provider.baseUrl ?? "",
      enabled: provider.enabled,
    },
  })
  const { control, formState } = form
  const vendor = PROVIDERS[provider.providerType]

  const submit = form.handleSubmit(async (values) => {
    const changed = formState.dirtyFields
    const body = replaceKey
      ? { apiKey: values.apiKey }
      : {
          ...(changed.name && { name: values.name }),
          ...(changed.enabled && { enabled: values.enabled }),
          ...(changed.baseUrl && { baseUrl: values.baseUrl || null }),
          ...(values.apiKey && { apiKey: values.apiKey }),
        }
    try {
      await update.mutateAsync({ id: provider.id, body })
      onClose()
    } catch (error) {
      showErrors(error, form.setError, ["name", "apiKey", "baseUrl"])
    }
  })

  return (
    <FormDialog
      title={replaceKey ? `Replace the key of ${provider.name}` : `Edit ${provider.name}`}
      description={
        replaceKey
          ? "The old key stops being used at once. The provider needs a new test afterwards."
          : `${vendor.label} provider. Leave the key empty to keep the current one.`
      }
      className="sm:max-w-xl"
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton
          pending={formState.isSubmitting}
          disabled={!formState.isDirty}
        >
          {replaceKey ? "Replace key" : "Save changes"}
        </SubmitButton>
      }
    >
      <div className="flex items-center gap-3 rounded-2xl border bg-muted/30 p-3">
        <ProviderMark type={provider.providerType} />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{provider.name}</p>
          <p className="text-xs text-muted-foreground">{vendor.label}</p>
        </div>
      </div>
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      {replaceKey ? null : (
        <TextField
          control={control}
          name="name"
          icon={PenLine}
          label="Name"
          maxLength={80}
          autoComplete="off"
        />
      )}
      <PasswordField
        control={control}
        name="apiKey"
        icon={KeyRound}
        label={replaceKey ? "New API key" : "New API key (optional)"}
        description={`${vendor.keyHint}. Revoke the old one on ${vendor.console} once this works.`}
        placeholder="Paste the key"
        autoComplete="off"
        spellCheck={false}
        autoFocus={replaceKey}
      />
      {replaceKey ? null : (
        <>
          <BaseUrlField control={control} initiallyOpen={!!provider.baseUrl} />
          <EnabledField control={control} />
        </>
      )}
    </FormDialog>
  )
}

/** What to do about each reason a test can fail. The message says what happened. */
const ADVICE: Partial<Record<AiCallError, string>> = {
  AUTHENTICATION: "Replace the key, then test again.",
  MODEL_NOT_FOUND: "Check the model's identifier, and that this key may use it.",
  RATE_LIMITED: "Wait a minute, or raise this account's quota.",
  TIMEOUT: "Try again shortly.",
  UNAVAILABLE: "Check the provider's status page.",
  INVALID_REQUEST: "This model may not fit the test: try another one.",
  BUDGET_EXCEEDED: "Raise the budget in Policy to test again.",
  AI_DISABLED: "Allow AI calls again in Policy.",
}

const OLLAMA_ADVICE: Partial<Record<AiCallError, string>> = {
  ...ADVICE,
  MODEL_NOT_FOUND: "Check the exact name of the model in Ollama.",
  TIMEOUT: "The first load of a model can take longer: try again.",
  UNAVAILABLE: "Start Ollama, or edit the address of this provider.",
}

/**
 * Sends one tiny real request through a model of the provider. It shows how
 * long the provider took, or why it failed and what to do.
 */
export function TestProviderDialog({
  provider,
  models,
  onClose,
}: {
  provider: AiProvider
  /** The provider's own. */
  models: AiModel[]
  onClose: () => void
}) {
  const usable = models.filter(({ enabled }) => enabled)
  const [modelId, setModelId] = React.useState(usable[0]?.id ?? "")
  const test = useTestAiProvider()
  const [opener] = React.useState(() => document.activeElement)
  const result = test.data
  const tested = usable.find(({ id }) => id === test.variables?.modelId)

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onCloseAutoFocus={returnFocusTo(opener)}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PlugZap className="size-4" /> Test {provider.name}
          </DialogTitle>
          <DialogDescription>
            {provider.providerType === "OLLAMA"
              ? "Ollama has 15 seconds to answer. If it is loading the model, try again."
              : "One tiny real request, answered in at most 15 seconds. It costs a fraction of a cent and counts in the budget."}
          </DialogDescription>
        </DialogHeader>

        {usable.length === 0 ? (
          <Alert>
            <PlugZap />
            <AlertTitle>No enabled model to answer</AlertTitle>
            <AlertDescription>
              Add a model of this provider in Models, then test it here.
            </AlertDescription>
          </Alert>
        ) : (
          <RadioGroup
            aria-label="Model that answers the test"
            value={modelId}
            onValueChange={setModelId}
            disabled={test.isPending}
            className="gap-2"
          >
            {usable.map((model) => {
              const { icon: Icon, label } = MODEL_TYPES[model.modelType]
              const id = `test-${model.id}`
              return (
                <FieldLabel key={model.id} htmlFor={id}>
                  <Field orientation="horizontal">
                    <FieldContent>
                      <FieldTitle>{model.displayName}</FieldTitle>
                      {model.displayName === model.modelIdentifier ? null : (
                        <FieldDescription className="font-mono text-xs">
                          {model.modelIdentifier}
                        </FieldDescription>
                      )}
                    </FieldContent>
                    <Badge variant="secondary" className="font-normal">
                      <Icon /> {label}
                    </Badge>
                    <RadioGroupItem id={id} value={model.id} />
                  </Field>
                </FieldLabel>
              )
            })}
          </RadioGroup>
        )}

        <div aria-live="polite">
          {test.isPending ? (
            <div className="flex items-center gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              Waiting for {PROVIDERS[provider.providerType].label}…
            </div>
          ) : test.error ? (
            <Alert variant="destructive" className="border-destructive/40">
              <XCircle />
              <AlertTitle>The test could not run</AlertTitle>
              <AlertDescription>{errorMessage(test.error)}</AlertDescription>
            </Alert>
          ) : result && tested ? (
            <TestResult
              result={result}
              model={tested}
              advice={provider.providerType === "OLLAMA" ? OLLAMA_ADVICE : ADVICE}
            />
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            disabled={!modelId || test.isPending}
            aria-busy={test.isPending}
            onClick={() => test.mutate({ id: provider.id, modelId })}
          >
            {test.isPending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <ArrowRight className="size-4" aria-hidden="true" />
            )}
            {result ? "Test again" : "Run the test"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TestResult({
  result: { connected, latencyMs, errorCode, message },
  model,
  advice,
}: {
  result: AiProviderTest
  model: AiModel
  advice: Partial<Record<AiCallError, string>>
}) {
  if (connected) {
    return (
      <div className="flex items-start gap-3 rounded-2xl border border-green-500/30 bg-green-500/10 p-4">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-green-600 dark:text-green-400" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{model.displayName} answered</p>
          <p className="text-xs text-muted-foreground">The provider now shows as connected.</p>
        </div>
        {latencyMs !== null ? (
          <Badge variant="secondary" className="font-mono">
            <Timer /> {latencyMs} ms
          </Badge>
        ) : null}
      </div>
    )
  }
  return (
    <Alert variant="destructive" className="border-destructive/40">
      <XCircle />
      <AlertTitle className="flex flex-wrap items-center gap-2">
        Failed
        {errorCode ? (
          <Badge variant="outline" className="font-mono text-[10px]">
            {errorCode}
          </Badge>
        ) : null}
      </AlertTitle>
      <AlertDescription className="space-y-1">
        {message ? <p>{message}</p> : null}
        {errorCode && advice[errorCode] ? <p>{advice[errorCode]}</p> : null}
      </AlertDescription>
    </Alert>
  )
}

/** Shown once a provider exists: what makes it useful comes next. */
export function ProviderAddedDialog({
  provider,
  onAddModel,
  onClose,
}: {
  provider: AiProvider
  onAddModel: () => void
  onClose: () => void
}) {
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mb-2 flex items-center gap-3">
            <ProviderMark type={provider.providerType} />
            <CheckCircle2 className="size-5 text-green-600 dark:text-green-400" />
          </div>
          <DialogTitle>{provider.name} is added</DialogTitle>
          <DialogDescription>
            Its key is encrypted. To use it, register one of its models, then
            test the connection with it.
          </DialogDescription>
        </DialogHeader>
        <ol className="space-y-2 text-sm" aria-label="Setup">
          <li className="flex items-center gap-2 text-muted-foreground">
            <CheckCircle2 className="size-4 text-green-600 dark:text-green-400" />
            Provider and encrypted key
          </li>
          <li className="flex items-center gap-2">
            <ArrowRight className="size-4 text-primary" />
            <span>
              A model, such as{" "}
              <code className="rounded bg-muted px-1 font-mono text-xs">
                {PROVIDERS[provider.providerType].example}
              </code>
            </span>
          </li>
          <li className="flex items-center gap-2 text-muted-foreground">
            <PlugZap className="size-4" /> A connection test
          </li>
        </ol>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            Later
          </Button>
          <Button type="button" onClick={onAddModel}>
            Add a model <ArrowRight className="size-4" />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
