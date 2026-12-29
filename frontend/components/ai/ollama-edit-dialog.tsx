"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { z } from "zod"

import { OllamaAddressFields, tidyAddress } from "@/components/ai/ollama-address-fields"
import { EnabledField } from "@/components/ai/provider-dialogs"
import { FormAlert, showErrors, SubmitButton, TextField } from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { useUpdateAiProvider } from "@/lib/api/ai"
import type { AiProvider } from "@/lib/api/models"
import { OLLAMA_DEFAULTS, ollamaAddressSchema, readOllamaAddress } from "@/lib/ollama-address"

const schema = ollamaAddressSchema.extend({
  name: z.string().trim().min(1, "Give it a name.").max(80),
  enabled: z.boolean(),
})

/** Renames, disables or moves an Ollama server. It has no key. */
export function EditOllamaDialog({
  provider,
  onClose,
}: {
  provider: AiProvider
  onClose: () => void
}) {
  const update = useUpdateAiProvider()
  const current = readOllamaAddress(provider.baseUrl ?? "")
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: provider.name,
      address: current?.address ?? OLLAMA_DEFAULTS.address,
      port: current?.port ?? OLLAMA_DEFAULTS.port,
      enabled: provider.enabled,
    },
  })
  const { control, formState } = form

  const save = form.handleSubmit(async ({ name, address, port, enabled }) => {
    const baseUrl = `${address}:${Number(port)}/v1`
    try {
      await update.mutateAsync({
        id: provider.id,
        body: {
          ...(name !== provider.name && { name }),
          ...(enabled !== provider.enabled && { enabled }),
          ...(baseUrl !== provider.baseUrl && { baseUrl }),
        },
      })
      onClose()
    } catch (error) {
      showErrors(error, form.setError, ["name"], { baseUrl: "address" })
    }
  })

  return (
    <FormDialog
      title={`Edit ${provider.name}`}
      description="Another address or port needs a new connection test."
      className="sm:max-w-xl"
      onSubmit={(event) => {
        tidyAddress(form)
        void save(event)
      }}
      onCancel={onClose}
      submit={
        <SubmitButton pending={formState.isSubmitting} disabled={!formState.isDirty}>
          Save changes
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>{formState.errors.root?.message}</FormAlert>
      <TextField control={control} name="name" label="Name" maxLength={80} autoComplete="off" />
      <OllamaAddressFields form={form} />
      <EnabledField control={control} />
    </FormDialog>
  )
}
