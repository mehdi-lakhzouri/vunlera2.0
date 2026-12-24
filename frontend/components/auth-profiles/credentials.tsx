"use client"

import type { Control, Path } from "react-hook-form"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { Cookie, KeyRound, UserRound } from "lucide-react"

import {
  CheckboxField,
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import { FormDialog } from "@/components/shared/form-dialog"
import { useReplaceAuthCredentials } from "@/lib/api/auth-profiles"
import type { AuthMethod, AuthProfile } from "@/lib/api/models"
import {
  credentialsSchema,
  NO_CREDENTIALS,
  toCredentials,
  type CredentialValues,
} from "@/lib/auth-profile-values"

/** Written once: nothing here ever comes back from the API. */
export function CredentialFields<T extends CredentialValues>({
  control,
  method,
}: {
  control: Control<T>
  method: AuthMethod
}) {
  const named = (name: keyof CredentialValues) => name as Path<T>
  return (
    <>
      {method === "MANUAL" ? (
        <PasswordField
          key="cookies"
          control={control}
          name={named("cookies")}
          icon={Cookie}
          label="Session cookies"
          description="In your browser, sign in, open the developer tools, then copy the Cookie header of a request. They stop working when that session ends."
          placeholder="SESSIONID=…; other=…"
          autoComplete="off"
          spellCheck={false}
        />
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          <TextField
            control={control}
            name={named("username")}
            icon={UserRound}
            label="User name"
            autoComplete="off"
            spellCheck={false}
            maxLength={200}
          />
          <PasswordField
            control={control}
            name={named("password")}
            icon={KeyRound}
            label="Password"
            // Not the usual dots, which look like a saved one.
            placeholder=""
            autoComplete="new-password"
            maxLength={500}
          />
        </div>
      )}
      <CheckboxField
        control={control}
        name={named("dedicatedAccount")}
        label="This account only exists for tests"
        description="ZAP can read the password during a test, and keeps it if its cleanup fails. Never use the account of a real person."
      />
    </>
  )
}

export function CredentialsDialog({
  profile,
  onClose,
}: {
  profile: AuthProfile
  onClose: () => void
}) {
  const { method, name, hasCredentials } = profile
  const replace = useReplaceAuthCredentials()
  const form = useForm<CredentialValues>({
    resolver: zodResolver(credentialsSchema(method)),
    defaultValues: NO_CREDENTIALS,
  })
  const { errors, isSubmitting, submitCount } = form.formState

  const submit = form.handleSubmit(async (values) => {
    try {
      await replace.mutateAsync({
        path: profile,
        body: toCredentials(method, values),
      })
      onClose()
    } catch (error) {
      showErrors(error, form.setError, ["username", "password", "cookies"])
    }
  })

  return (
    <FormDialog
      title={`${hasCredentials ? "Replace" : "Add"} the credentials of ${name}`}
      description={
        hasCredentials
          ? "The saved ones cannot be shown. These replace them, and the profile has to be tested again."
          : "They are encrypted, and nobody can read them again."
      }
      onSubmit={submit}
      onCancel={onClose}
      submit={
        <SubmitButton pending={isSubmitting}>Save credentials</SubmitButton>
      }
    >
      <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
      <CredentialFields control={form.control} method={method} />
    </FormDialog>
  )
}
