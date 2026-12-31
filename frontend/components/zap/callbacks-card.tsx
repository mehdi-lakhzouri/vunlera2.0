"use client"

import * as React from "react"
import { useForm, useWatch } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  CircleOff,
  EthernetPort,
  Globe,
  KeyRound,
  Pencil,
  PhoneIncoming,
  Radar,
  Server,
  TriangleAlert,
} from "lucide-react"
import { z } from "zod"

import { ChoiceField } from "@/components/forms/choice-field"
import {
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { LoadError } from "@/components/shared/load-error"
import { CALLBACK_SERVICES } from "@/components/zap/zap-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapCallbacks, ZapCallbackService } from "@/lib/api/models"
import { useSaveZapCallbacks, useZapCallbacks } from "@/lib/api/zap"
import { readOrigin } from "@/lib/target-scope"

const PROBLEMS: Record<
  NonNullable<ZapCallbacks["problem"]>,
  { title: string; advice: string }
> = {
  ADDRESS_MISSING: {
    title: "Not ready: ZAP has no address to give",
    advice:
      "Enter the address and the port where the tested applications can reach ZAP. Until then, the rules that wait for a call may find nothing.",
  },
  ADD_ON_MISSING: {
    title: "Not ready: an add-on is missing",
    advice: "Install OAST Support from the add-ons of the Capabilities tab.",
  },
}

/** What each choice means for the scans, once it is ready. */
const EFFECTS: Record<ZapCallbackService, string> = {
  OFF: "The rules that wait for a call, such as server-side request forgery, may find nothing.",
  PRIVATE:
    "The calls stay between the application and ZAP. Log4Shell is left out: it needs a public server.",
  PUBLIC:
    "Whoever runs this server sees the calls of the application. ZAP must restart to leave a server or a token that it already used.",
}

/** The server that an attack may ask the application to call. */
export function CallbacksCard() {
  const { data, error, refetch } = useZapCallbacks()
  const [editing, setEditing] = React.useState(false)
  if (!data) {
    return error ? (
      <LoadError error={error} onRetry={() => void refetch()} />
    ) : (
      <Skeleton className="h-40 rounded-3xl" aria-busy="true" />
    )
  }
  const problem = data.problem && PROBLEMS[data.problem]
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <PhoneIncoming aria-hidden className="size-4 text-muted-foreground" />
          Callbacks
        </CardTitle>
        <CardDescription className="max-w-prose">
          Some weaknesses only show when the application calls a server. This is the
          server that active scans use.
        </CardDescription>
        <CardAction>
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil data-icon="inline-start" /> Edit callbacks
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <div>
          <p className="font-medium">{CALLBACK_SERVICES[data.service]}</p>
          <Destination callbacks={data} />
        </div>
        {problem ? (
          <Alert className="border-yellow-500/40 bg-yellow-500/10">
            <TriangleAlert />
            <AlertTitle>{problem.title}</AlertTitle>
            <AlertDescription>{problem.advice}</AlertDescription>
          </Alert>
        ) : (
          <p className="max-w-prose text-muted-foreground">{EFFECTS[data.service]}</p>
        )}
      </CardContent>
      {editing ? (
        <CallbacksDialog callbacks={data} onClose={() => setEditing(false)} />
      ) : null}
    </Card>
  )
}

function Destination({
  callbacks: { service, address, port, server, hasToken },
}: {
  callbacks: ZapCallbacks
}) {
  const value =
    service === "PRIVATE"
      ? address && `${address.includes(":") ? `[${address}]` : address}:${port}`
      : service === "PUBLIC"
        ? server
        : null
  if (!value) return null
  return (
    <p className="font-mono text-xs break-all text-muted-foreground">
      {value}
      {service === "PUBLIC" && hasToken ? ", with a token" : null}
    </p>
  )
}

const CHOICES = [
  {
    value: "OFF",
    label: CALLBACK_SERVICES.OFF,
    icon: CircleOff,
    hint: "Vunlera sets no server up.",
  },
  {
    value: "PRIVATE",
    label: CALLBACK_SERVICES.PRIVATE,
    icon: Radar,
    hint: "Nobody else sees the calls.",
  },
  {
    value: "PUBLIC",
    label: CALLBACK_SERVICES.PUBLIC,
    icon: Globe,
    hint: "Also finds Log4Shell. Its owner sees the calls.",
  },
] as const

const text = z.string().trim()

/** The Python service checks again, and further. */
const schema = z
  .object({
    service: z.enum(["OFF", "PRIVATE", "PUBLIC"]),
    address: text,
    port: text,
    server: text,
    token: text
      .min(8, "A token has at least 8 characters.")
      .max(200, "Use at most 200 characters.")
      .or(z.literal("")),
  })
  .superRefine(({ service, address, port, server }, context) => {
    const refuse = (path: string, message: string) =>
      context.addIssue({ code: "custom", path: [path], message })
    if (service === "PRIVATE") {
      if (!address) refuse("address", "Address is required.")
      if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65_535) {
        refuse("port", "Enter a port from 1 to 65535.")
      }
    }
    if (service === "PUBLIC" && !readOrigin(server)?.startsWith("https://")) {
      refuse("server", "Write https:// and the host only, such as https://oast.example.com.")
    }
  })

function CallbacksDialog({
  callbacks,
  onClose,
}: {
  callbacks: ZapCallbacks
  onClose: () => void
}) {
  const save = useSaveZapCallbacks()
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      service: callbacks.service,
      address: callbacks.address ?? "",
      port: callbacks.port?.toString() ?? "",
      server: callbacks.server ?? "",
      token: "",
    },
  })
  const { control, formState } = form
  const service = useWatch({ control, name: "service" })

  const submit = form.handleSubmit(async ({ service, address, port, server, token }) => {
    try {
      // What the choice does not use stays as it is.
      await save.mutateAsync({
        service,
        ...(service === "PRIVATE" && { address, port: Number(port) }),
        ...(service === "PUBLIC" && { server, ...(token && { token }) }),
      })
      onClose()
    } catch (error) {
      showErrors(error, form.setError, ["address", "port", "server", "token"])
    }
  })

  return (
    <FormDialog
      title="Edit callbacks"
      description="ZAP learns it at the next active scan."
      className="sm:max-w-2xl"
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton pending={formState.isSubmitting} disabled={!formState.isDirty}>
          Save callbacks
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      <ChoiceField
        control={control}
        name="service"
        label="Server"
        choices={CHOICES}
        columns="sm:grid-cols-3"
      />
      {service === "PRIVATE" ? (
        <>
          <TextField
            control={control}
            name="address"
            icon={Server}
            label="Address of ZAP"
            description="A name or an IP address that the tested applications can reach."
            placeholder="zap.example.com"
            spellCheck={false}
            autoComplete="off"
            className="font-mono text-sm"
          />
          <TextField
            control={control}
            name="port"
            icon={EthernetPort}
            label="Port"
            description="Another one than the port of its API. It must be open to the applications."
            placeholder="9095"
            inputMode="numeric"
            autoComplete="off"
            className="font-mono text-sm"
          />
        </>
      ) : null}
      {service === "PUBLIC" ? (
        <>
          <TextField
            control={control}
            name="server"
            icon={Globe}
            label="Interactsh server"
            description="Your own, or a public one. Vunlera suggests none."
            placeholder="https://oast.example.com"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            className="font-mono text-sm"
          />
          <PasswordField
            control={control}
            name="token"
            icon={KeyRound}
            label={callbacks.hasToken ? "New token (optional)" : "Token (optional)"}
            description={
              callbacks.hasToken
                ? "Leave it empty to keep the current one. A new server forgets it."
                : "Only for a server that asks for one. Stored encrypted, never shown again."
            }
            placeholder="Paste the token"
            autoComplete="off"
            spellCheck={false}
          />
          <Alert className="border-yellow-500/40 bg-yellow-500/10">
            <TriangleAlert />
            <AlertTitle>The calls leave your network</AlertTitle>
            <AlertDescription>
              Whoever runs this server learns which applications called it, and from
              where. Use your own server for a confidential application.
            </AlertDescription>
          </Alert>
        </>
      ) : null}
    </FormDialog>
  )
}
