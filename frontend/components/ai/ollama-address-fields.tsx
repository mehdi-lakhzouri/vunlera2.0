import type { Control, FieldValues, Path, PathValue, UseFormReturn } from "react-hook-form"

import { TextField } from "@/components/forms/fields"
import { readOllamaAddress } from "@/lib/ollama-address"

interface AddressValues extends FieldValues {
  address: string
  port: string
}

/** Moves the port of a pasted address to its own field. */
export function tidyAddress<T extends AddressValues>({ getValues, setValue }: UseFormReturn<T>) {
  const read = readOllamaAddress(getValues("address" as Path<T>))
  if (!read) return
  const change = (name: string, value: string) =>
    setValue(name as Path<T>, value as PathValue<T, Path<T>>, { shouldDirty: true })
  if (read.address !== getValues("address" as Path<T>)) change("address", read.address)
  if (read.port && read.port !== getValues("port" as Path<T>)) change("port", read.port)
}

export function OllamaAddressFields<T extends AddressValues>({
  form,
  disabled,
}: {
  form: UseFormReturn<T>
  disabled?: boolean
}) {
  const control = form.control as Control<T>
  return (
    <div className="grid items-start gap-4 sm:grid-cols-[1fr_8rem]">
      <TextField
        control={control}
        name={"address" as Path<T>}
        label="Address"
        description="As the AI engine reaches it. Another machine: its IP address."
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        onBlurCapture={() => tidyAddress(form)}
      />
      <TextField
        control={control}
        name={"port" as Path<T>}
        label="Port"
        inputMode="numeric"
        autoComplete="off"
        disabled={disabled}
      />
    </div>
  )
}
