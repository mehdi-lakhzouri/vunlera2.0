"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Globe, KeyRound, LockKeyhole, Timer } from "lucide-react"
import { z } from "zod"

import {
  FormAlert,
  FormField,
  PasswordField,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { InfoTip } from "@/components/shared/info-tip"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Slider } from "@/components/ui/slider"
import { ApiError } from "@/lib/api/errors"
import type { ZapSettings } from "@/lib/api/models"
import { useReplaceZapKey, useSaveZapSettings } from "@/lib/api/zap"
import { readOrigin } from "@/lib/target-scope"

/** The Python service's limits. */
const apiKey = z
  .string()
  .trim()
  .min(8, "A key has at least 8 characters.")
  .max(200, "Use at most 200 characters.")

const DEFAULT_TIMEOUT = 5

const WHERE_IS_THE_KEY = "In ZAP: Options, then API."

/** The service names its variable; say what to do with it. */
function explain(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error
  const refused = error.issues.some(({ messages }) =>
    messages.some((message) => message.includes("ZAP_ALLOWED_ORIGINS")),
  )
  if (!refused) return error
  return new ApiError(error.code, error.message, error.status, {
    details: [
      {
        field: "baseUrl",
        messages: [
          "This address is not allowed yet. Add it to ZAP_ALLOWED_ORIGINS in the AI engine's environment, then restart it.",
        ],
      },
    ],
  })
}

/** Connects a ZAP, or changes how it is reached. The key is never shown again. */
export function ConnectionDialog({
  settings,
  onSaved,
  onClose,
}: {
  settings: ZapSettings
  /** The new connection has not been checked yet. */
  onSaved: () => void
  onClose: () => void
}) {
  const { configured, baseUrl, timeoutSeconds, enabled } = settings
  const save = useSaveZapSettings()
  const form = useForm({
    resolver: zodResolver(
      z
        .object({
          baseUrl: z
            .string()
            .trim()
            .min(1, "Address is required.")
            .refine((value) => value === "" || readOrigin(value), {
              message:
                "Write the scheme, host and port only, such as http://192.0.2.10:8080.",
            }),
          apiKey: apiKey.or(z.literal("")),
          timeoutSeconds: z.number(),
        })
        .superRefine((values, context) => {
          // The stored key must not follow to another address.
          const moved = readOrigin(values.baseUrl) !== baseUrl
          if (values.apiKey || (configured && !moved)) return
          context.addIssue({
            code: "custom",
            path: ["apiKey"],
            message: configured
              ? "Enter the key again to change the address."
              : "Key is required.",
          })
        }),
    ),
    defaultValues: {
      baseUrl: baseUrl ?? "",
      apiKey: "",
      timeoutSeconds: timeoutSeconds ?? DEFAULT_TIMEOUT,
    },
  })
  const { control, formState } = form

  const submit = form.handleSubmit(async ({ apiKey, ...values }) => {
    try {
      await save.mutateAsync({
        ...values,
        ...(apiKey && { apiKey }),
        enabled: configured ? enabled : true,
      })
      onClose()
      onSaved()
    } catch (error) {
      showErrors(explain(error), form.setError, ["baseUrl", "apiKey"])
    }
  })

  return (
    <FormDialog
      title={configured ? "Edit the connection" : "Connect ZAP"}
      description={
        configured
          ? "The connection is checked as soon as you save."
          : "Vunlera drives your own ZAP. The connection is checked as soon as you save."
      }
      className="sm:max-w-xl"
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton
          pending={formState.isSubmitting}
          disabled={configured && !formState.isDirty}
        >
          {configured ? "Save and check" : "Connect"}
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      <TextField
        control={control}
        name="baseUrl"
        icon={Globe}
        label="Address"
        description="The scheme, host and port where ZAP listens."
        placeholder="http://192.0.2.10:8080"
        inputMode="url"
        spellCheck={false}
        autoComplete="off"
        className="font-mono text-sm"
      />
      <PasswordField
        control={control}
        name="apiKey"
        icon={KeyRound}
        label={configured ? "New key (optional)" : "API key"}
        description={
          configured
            ? "Leave it empty to keep the current one. A new address needs it again."
            : WHERE_IS_THE_KEY
        }
        placeholder="Paste the key"
        autoComplete="off"
        spellCheck={false}
      />
      <FormField
        control={control}
        name="timeoutSeconds"
        icon={Timer}
        label="Time to answer"
        info={
          <InfoTip label="About the time to answer">
            How long Vunlera waits for each answer of ZAP. Raise it when ZAP runs
            far away or on a busy machine.
          </InfoTip>
        }
      >
        {({ value, onChange, id, onBlur }) => (
          <div className="flex items-center gap-4">
            <Slider
              id={id}
              aria-label="Time to answer, in seconds"
              min={1}
              max={10}
              step={1}
              value={[value as number]}
              onValueChange={([next]) => onChange(next)}
              onBlur={onBlur}
            />
            <span className="w-10 text-right text-sm tabular-nums">
              {value as number} s
            </span>
          </div>
        )}
      </FormField>
      <Alert>
        <LockKeyhole />
        <AlertTitle>Stored encrypted, never shown again</AlertTitle>
        <AlertDescription>
          Only the AI engine can read the key. To change it later, you replace it.
        </AlertDescription>
      </Alert>
    </FormDialog>
  )
}

const keySchema = z.object({ apiKey })

export function ReplaceKeyDialog({
  onSaved,
  onClose,
}: {
  onSaved: () => void
  onClose: () => void
}) {
  const replace = useReplaceZapKey()
  const form = useForm({
    resolver: zodResolver(keySchema),
    defaultValues: { apiKey: "" },
  })
  const { control, formState } = form

  const submit = form.handleSubmit(async ({ apiKey }) => {
    try {
      await replace.mutateAsync(apiKey)
      onClose()
      onSaved()
    } catch (error) {
      showErrors(error, form.setError, ["apiKey"])
    }
  })

  return (
    <FormDialog
      title="Replace the key"
      description="The old key stops being used at once, and the connection is checked."
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton pending={formState.isSubmitting}>Replace key</SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      <PasswordField
        control={control}
        name="apiKey"
        icon={KeyRound}
        label="New key"
        description={WHERE_IS_THE_KEY}
        placeholder="Paste the key"
        autoComplete="off"
        spellCheck={false}
        autoFocus
      />
    </FormDialog>
  )
}
