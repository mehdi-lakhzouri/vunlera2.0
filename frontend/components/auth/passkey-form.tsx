"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import {
  FormAlert,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields";
import { FieldGroup } from "@/components/ui/field";
import { useAddPasskey, useRenamePasskey } from "@/lib/api/account";

const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Give this passkey a name.")
    .max(64, "Use at most 64 characters."),
});

/** Registers a passkey, or renames the given one. */
export function PasskeyForm({
  passkey,
  onDone,
}: {
  passkey?: { id: string; name: string | null };
  onDone: () => void;
}) {
  const add = useAddPasskey();
  const rename = useRenamePasskey();
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: passkey?.name ?? "" },
  });

  const submit = handleSubmit(async ({ name }) => {
    try {
      await (passkey
        ? rename.mutateAsync({ id: passkey.id, name })
        : add.mutateAsync(name));
      onDone();
    } catch (error) {
      showErrors(error, setError);
    }
  });

  return (
    <form noValidate onSubmit={submit}>
      <FieldGroup>
        <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
        <TextField
          control={control}
          name="name"
          label="Name"
          description="To recognise it later, for example “Work laptop”."
          autoComplete="off"
          autoFocus
        />
        <SubmitButton pending={isSubmitting} className="h-10 w-full">
          {passkey ? "Rename" : "Create passkey"}
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}
