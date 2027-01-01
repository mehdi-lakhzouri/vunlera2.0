"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Globe, KeyRound, LockKeyhole, Timer } from "lucide-react"
import { z } from "zod"

import {
  FormAlert,
  FormField,
  PasswordField,
  SelectField,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { InfoTip } from "@/components/shared/info-tip"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { FieldDescription } from "@/components/ui/field"
import { Slider } from "@/components/ui/slider"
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

type ZapAddress = { protocol: "http" | "https"; host: string; port: string }

function addressFields(baseUrl: string | null): ZapAddress {
  const url = baseUrl ? new URL(baseUrl) : null
  const protocol = url?.protocol === "https:" ? "https" : "http"
  const port = url ? url.port || (protocol === "https" ? "443" : "80") : "8080"
  return { protocol, host: url?.hostname ?? "", port }
}

function hostForUrl(host: string) {
  return host.includes(":") && !host.startsWith("[") ? `[${host}]` : host
}

function zapOrigin({ protocol, host, port }: ZapAddress) {
  return readOrigin(`${protocol}://${hostForUrl(host)}:${port}`)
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
          protocol: z.enum(["http", "https"]),
          host: z
            .string()
            .trim()
            .min(1, "Enter a host or IP address.")
            .refine(
              (host) => !host || (!/[/%*]/.test(host) && readOrigin(`http://${hostForUrl(host)}`)),
              "Enter only the host or IP address.",
            ),
          port: z.string().trim().refine(
            (port) => /^\d{1,5}$/.test(port) && Number(port) >= 1 && Number(port) <= 65535,
            "Use 1–65535.",
          ),
          apiKey: apiKey.or(z.literal("")),
          timeoutSeconds: z.number(),
        })
        .superRefine((values, context) => {
          // The stored key must not follow to another address.
          const moved = zapOrigin(values) !== baseUrl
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
      ...addressFields(baseUrl),
      apiKey: "",
      timeoutSeconds: timeoutSeconds ?? DEFAULT_TIMEOUT,
    },
  })
  const { control, formState } = form

  const submit = form.handleSubmit(async (values) => {
    const origin = zapOrigin(values)
    if (!origin) {
      form.setError("host", { message: "Check the host and port." })
      return
    }
    try {
      await save.mutateAsync({
        baseUrl: origin,
        timeoutSeconds: values.timeoutSeconds,
        ...(values.apiKey && { apiKey: values.apiKey }),
        enabled: configured ? enabled : true,
      })
      onClose()
      onSaved()
    } catch (error) {
      showErrors(error, form.setError, ["apiKey"], { baseUrl: "host" })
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
      <div className="space-y-2">
        <div className="grid grid-cols-[6rem_minmax(0,1fr)_4.5rem] items-start gap-2 sm:grid-cols-[7rem_minmax(0,1fr)_6rem] sm:gap-3">
          <SelectField
            control={control}
            name="protocol"
            label="Protocol"
            options={[
              { value: "http", label: "HTTP" },
              { value: "https", label: "HTTPS" },
            ]}
          />
          <TextField
            control={control}
            name="host"
            icon={Globe}
            label="Host or IP"
            placeholder="192.168.119.10"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            className="font-mono text-sm"
          />
          <TextField
            control={control}
            name="port"
            label="Port"
            inputMode="numeric"
            autoComplete="off"
            className="font-mono text-sm"
          />
        </div>
        <FieldDescription className="text-xs">Use HTTPS in production.</FieldDescription>
      </div>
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
