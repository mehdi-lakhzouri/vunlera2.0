"use client"

import * as React from "react"
import { zodResolver } from "@hookform/resolvers/zod"
import { ArrowLeft, ArrowRight, CheckCircle2, Loader2, PlugZap, XCircle } from "lucide-react"
import { useForm, useWatch } from "react-hook-form"
import { z } from "zod"

import { OllamaAddressFields, tidyAddress } from "@/components/ai/ollama-address-fields"
import { ProviderProgress } from "@/components/ai/provider-progress"
import { FormAlert, FormField, showErrors, SubmitButton, TextField } from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useCreateOllama, useDiscoverOllama, useTestAiProvider } from "@/lib/api/ai"
import { errorMessage } from "@/lib/api/errors"
import { AI_PAGE, openTab } from "@/lib/navigation"
import { OLLAMA_DEFAULTS, ollamaAddressSchema, readOllamaAddress } from "@/lib/ollama-address"

const integer = (max: number) =>
  z.string().refine(
    (value) => /^\d+$/.test(value) && Number(value) > 0 && Number(value) <= max,
    `Enter a whole number between 1 and ${max.toLocaleString("en-US")}.`,
  )

const schema = ollamaAddressSchema.extend({
  name: z.string().trim().min(1, "Give this connection a name.").max(80),
  modelIdentifier: z.string().trim().regex(
    /^[\w][\w.:/@-]{0,159}$/,
    "Use the exact model name, including its tag.",
  ),
  contextWindow: integer(100_000_000),
  maxOutputTokens: integer(100_000_000),
}).refine(
  (values) => Number(values.maxOutputTokens) < Number(values.contextWindow),
  { path: ["maxOutputTokens"], message: "Leave room for the prompt in the context window." },
)

/** What the API expects, or null while the two fields are not valid. */
function serverOf(address: string, port: string) {
  const read = readOllamaAddress(address)
  if (!read || !ollamaAddressSchema.shape.port.safeParse(port).success) return null
  return { address: read.address, port: Number(read.port ?? port) }
}

/** Adds an Ollama server: its address, then one of its models, then a real answer. */
export function OllamaSetup({
  onBack,
  onClose,
}: {
  onBack: () => void
  onClose: () => void
}) {
  const [selecting, setSelecting] = React.useState(false)
  const discover = useDiscoverOllama()
  const create = useCreateOllama()
  const test = useTestAiProvider()
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: "Ollama local",
      ...OLLAMA_DEFAULTS,
      modelIdentifier: "",
      contextWindow: "4096",
      maxOutputTokens: "2048",
    },
  })
  const { control, formState, setValue } = form
  const [address, port] = useWatch({ control, name: ["address", "port"] })
  const modelName = useWatch({ control, name: "modelIdentifier" })
  const server = serverOf(address, port)
  const asked = discover.variables
  // An answer is only worth something for the server that gave it.
  const checked =
    server && asked?.address === server.address && asked.port === server.port
      ? discover.data
      : undefined
  const models = checked?.models ?? []
  const selected = models.find(({ identifier }) => identifier === modelName)
  const busy = discover.isPending || create.isPending || formState.isSubmitting

  function selectModel(identifier: string, contextWindow: number | null) {
    const context = contextWindow ?? 4096
    setValue("modelIdentifier", identifier)
    setValue("contextWindow", String(context))
    setValue("maxOutputTokens", String(Math.max(1, Math.min(2048, Math.floor(context / 2)))))
    form.clearErrors(["modelIdentifier", "contextWindow", "maxOutputTokens"])
  }

  async function check() {
    if (discover.isPending || create.isPending) return
    tidyAddress(form)
    if (!(await form.trigger(["name", "address", "port"], { shouldFocus: true }))) return
    const server = serverOf(form.getValues("address"), form.getValues("port"))
    if (!server) return
    form.clearErrors("root")
    try {
      const result = await discover.mutateAsync(server)
      const first = result.models[0]
      selectModel(first?.identifier ?? "", first?.contextWindow ?? null)
    } catch (error) {
      showErrors(error, form.setError, ["address", "port"])
    }
  }

  const save = form.handleSubmit(async (values) => {
    try {
      const connection = await create.mutateAsync({
        ...values,
        port: Number(values.port),
        contextWindow: Number(values.contextWindow),
        maxOutputTokens: Number(values.maxOutputTokens),
      })
      test.mutate({ id: connection.providerId, modelId: connection.modelId })
    } catch (error) {
      showErrors(error, form.setError, ["modelIdentifier", "contextWindow", "maxOutputTokens"])
    }
  })

  const submit: React.FormEventHandler = async (event) => {
    event.preventDefault()
    if (busy) return
    if (selecting) await save(event)
    else if (!checked) await check()
    else if (await form.trigger("name", { shouldFocus: true })) {
      form.clearErrors("root")
      setSelecting(true)
    }
  }

  if (create.data) {
    const result = test.data
    const { providerId, modelId } = create.data
    return (
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Ollama connection test</DialogTitle>
            <DialogDescription>
              {form.getValues("name")} and {modelName} are saved.
            </DialogDescription>
          </DialogHeader>
          <div aria-live="polite">
            {test.isPending ? (
              <p className="flex items-center gap-2">
                <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
                Waiting for {modelName} to answer…
              </p>
            ) : result?.connected ? (
              <Alert className="border-green-500/30 bg-green-500/10">
                <CheckCircle2 />
                <AlertTitle>Connected</AlertTitle>
                <AlertDescription>
                  {modelName} answered in {result.latencyMs} ms.
                </AlertDescription>
              </Alert>
            ) : (
              <Alert variant="destructive">
                <XCircle />
                <AlertTitle>Connection test failed</AlertTitle>
                <AlertDescription>
                  {test.error ? errorMessage(test.error) : result?.message}
                  {result?.errorCode === "TIMEOUT" && " The first load can take longer. Try again."}
                </AlertDescription>
              </Alert>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={onClose}>Close</Button>
            {result?.connected ? (
              <Button onClick={() => {
                onClose()
                openTab(AI_PAGE, "profiles")
              }}>
                Configure profiles <ArrowRight />
              </Button>
            ) : (
              <Button
                disabled={test.isPending}
                onClick={() => test.mutate({ id: providerId, modelId })}
              >
                Test again
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    )
  }

  return (
    <FormDialog
      title="Add an LLM provider"
      description={selecting
        ? "Choose an installed chat model or enter its name manually."
        : "Connect to Ollama on this machine or on another one."}
      className="gap-4 sm:max-w-xl [&_[data-slot=dialog-footer]]:flex-row [&_[data-slot=dialog-footer]]:flex-wrap [&_[data-slot=dialog-footer]]:justify-end"
      onSubmit={submit}
      onCancel={() => { if (!create.isPending) onClose() }}
      back={
        <Button type="button" variant="ghost" disabled={busy} onClick={() => {
          if (selecting) {
            form.clearErrors()
            setSelecting(false)
          } else onBack()
        }}>
          <ArrowLeft /> Back
        </Button>
      }
      submit={
        <SubmitButton pending={busy}>
          {selecting ? "Add & test" : checked ? "Next" : "Check connection"}
          {selecting || checked ? <ArrowRight /> : <PlugZap />}
        </SubmitButton>
      }
    >
      <ProviderProgress step={selecting ? 3 : 2} label={selecting ? "Model" : "Connection"} />
      <FormAlert>{formState.errors.root?.message}</FormAlert>
      {selecting ? (
        <>
          {models.length > 1 && (
            <Select
              value={selected?.identifier ?? ""}
              onValueChange={(value) => {
                const selected = models.find(({ identifier }) => identifier === value)
                if (selected) selectModel(selected.identifier, selected.contextWindow)
              }}
            >
              <SelectTrigger aria-label="Detected models" className="h-10 w-full">
                <SelectValue placeholder="Select a detected model" />
              </SelectTrigger>
              <SelectContent>
                {models.map(({ identifier }) => (
                  <SelectItem value={identifier} key={identifier}>{identifier}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <FormField
            control={control}
            name="modelIdentifier"
            label="Model name"
            description={selected
              ? "Detected in Ollama. You can edit the name."
              : "Enter the exact name of a model installed in Ollama."}
          >
            {(field) => (
              <Input
                {...field}
                className="h-10 font-mono"
                placeholder="qwen3.5:4b"
                spellCheck={false}
                autoComplete="off"
                disabled={busy}
                onChange={(event) => {
                  const value = event.target.value
                  const match = models.find(({ identifier }) => identifier === value)
                  if (match) selectModel(match.identifier, match.contextWindow)
                  else field.onChange(event)
                }}
              />
            )}
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              control={control}
              name="contextWindow"
              label="Context window"
              inputMode="numeric"
              disabled={busy}
              description={selected?.contextWindow
                ? "Detected from the running model."
                : "Match Ollama’s context size in tokens."}
            />
            <TextField
              control={control}
              name="maxOutputTokens"
              label="Maximum output"
              inputMode="numeric"
              disabled={busy}
              description="Tokens per answer."
            />
          </div>
          <p className="text-sm text-muted-foreground">
            Add & test saves this connection and sends a short prompt to the model.
          </p>
        </>
      ) : (
        <>
          <TextField control={control} name="name" label="Name" maxLength={80} disabled={busy} />
          <OllamaAddressFields form={form} disabled={busy} />
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <code className="min-w-0 break-all text-muted-foreground">
              {server ? `${server.address}:${server.port}/v1` : "\u00a0"}
            </code>
            {checked && (
              <Button type="button" variant="outline" size="sm" onClick={check} disabled={busy}>
                Check again
              </Button>
            )}
          </div>
          {checked && (
            <Alert className="border-green-500/30 bg-green-500/10" role="status">
              <CheckCircle2 />
              <AlertTitle>Ollama is reachable</AlertTitle>
              <AlertDescription>
                {models.length === 0
                  ? "No models reported. You can enter a model name manually."
                  : models.length === 1
                    ? `Detected ${models[0].identifier}.`
                    : `Detected ${models.length} installed models.`}
              </AlertDescription>
            </Alert>
          )}
        </>
      )}
    </FormDialog>
  )
}
