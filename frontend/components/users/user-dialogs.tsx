"use client"

import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { z } from "zod"

import {
  FormAlert,
  SelectField,
  showErrors,
  SubmitButton,
  TextareaField,
  TextField,
} from "@/components/forms/fields"
import { PhoneField, phoneSchema } from "@/components/forms/phone-field"
import { FormDialog } from "@/components/shared/form-dialog"
import type { GlobalRole, UserSummary } from "@/lib/api/models"
import {
  useChangeUserRole,
  useSuspendUser,
  useSuspendUsers,
  useUpdateUser,
} from "@/lib/api/users"
import { GLOBAL_ROLES, ROLE_DESCRIPTIONS } from "@/lib/auth/permissions"
import { humanize } from "@/lib/utils"
import { personNameSchema } from "@/lib/validation"

interface FormProps {
  user: UserSummary
  onDone: () => void
}

const identitySchema = z.object({
  firstName: personNameSchema("First name"),
  lastName: personNameSchema("Last name"),
  phone: phoneSchema,
})

export function EditUserForm({ user, onDone }: FormProps) {
  const update = useUpdateUser()
  const form = useForm({
    resolver: zodResolver(identitySchema),
    defaultValues: {
      firstName: user.firstName ?? "",
      lastName: user.lastName ?? "",
      phone: user.phone ?? "",
    },
  })
  const { control, formState } = form

  const submit = form.handleSubmit(async ({ phone, ...names }) => {
    try {
      await update.mutateAsync({
        id: user.id,
        body: { ...names, phone: phone || null },
      })
      onDone()
    } catch (error) {
      showErrors(error, form.setError, ["firstName", "lastName", "phone"])
    }
  })

  return (
    <FormDialog
      title={`Edit ${user.name}`}
      description="The e-mail address can only be changed by its owner."
      onSubmit={submit}
      onCancel={onDone}
      submit={
        <SubmitButton pending={formState.isSubmitting} disabled={!formState.isDirty}>
          Save changes
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
        <TextField control={control} name="firstName" label="First name" />
        <TextField control={control} name="lastName" label="Last name" />
      </div>
      <PhoneField control={control} name="phone" label="Phone (optional)" />
    </FormDialog>
  )
}

const roleSchema = z.object({ role: z.enum(GLOBAL_ROLES) })

export function ChangeRoleForm({ user, onDone }: FormProps) {
  const change = useChangeUserRole()
  const form = useForm<{ role: GlobalRole }>({
    resolver: zodResolver(roleSchema),
    defaultValues: { role: user.role },
  })
  const { control, formState } = form

  const submit = form.handleSubmit(async ({ role }) => {
    try {
      await change.mutateAsync({ id: user.id, role })
      onDone()
    } catch (error) {
      showErrors(error, form.setError, ["role"])
    }
  })

  return (
    <FormDialog
      title={`Change the role of ${user.name}`}
      description="They are signed out everywhere, and notified. As a viewer, they also become a viewer in each of their projects."
      onSubmit={submit}
      onCancel={onDone}
      submit={
        <SubmitButton pending={formState.isSubmitting} disabled={!formState.isDirty}>
          Change role
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      <SelectField
        control={control}
        name="role"
        label="Role"
        options={GLOBAL_ROLES.map((role) => ({
          value: role,
          label: `${humanize(role)} — ${ROLE_DESCRIPTIONS[role]}`,
        }))}
      />
    </FormDialog>
  )
}

const suspensionSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(1, "Say why: other administrators will see it.")
    .max(500, "Use at most 500 characters."),
  expiresAt: z
    .string()
    .refine((value) => !value || new Date(value) > new Date(), {
      message: "Choose a date in the future.",
    }),
})

/** One user, or several: the same reason and end for all of them. */
export function SuspendUsersForm({
  users,
  onDone,
}: {
  users: UserSummary[]
  onDone: () => void
}) {
  const suspendOne = useSuspendUser()
  const suspendAll = useSuspendUsers()
  const form = useForm({
    resolver: zodResolver(suspensionSchema),
    defaultValues: { reason: "", expiresAt: "" },
  })
  const { control, formState } = form

  const submit = form.handleSubmit(async ({ reason, expiresAt }) => {
    try {
      const body = {
        reason,
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
      }
      if (users.length === 1) {
        await suspendOne.mutateAsync({ id: users[0].id, body })
      } else {
        await suspendAll.mutateAsync(users.map(({ id }) => ({ id, body })))
      }
      onDone()
    } catch (error) {
      showErrors(error, form.setError, ["reason", "expiresAt"])
    }
  })

  return (
    <FormDialog
      title={`Suspend ${users.length === 1 ? users[0].name : `${users.length} users`}?`}
      description="They are signed out everywhere and cannot sign in until the suspension ends."
      onSubmit={submit}
      onCancel={onDone}
      submit={
        <SubmitButton variant="destructive" pending={formState.isSubmitting}>
          Suspend
        </SubmitButton>
      }
    >
      <FormAlert key={formState.submitCount}>
        {formState.errors.root?.message}
      </FormAlert>
      <TextareaField
        control={control}
        name="reason"
        label="Reason"
        description="Only administrators see it."
        rows={3}
        maxLength={500}
      />
      <TextField
        control={control}
        name="expiresAt"
        type="datetime-local"
        label="Until (optional)"
        description="Without a date, the suspension lasts until an administrator lifts it."
      />
    </FormDialog>
  )
}
