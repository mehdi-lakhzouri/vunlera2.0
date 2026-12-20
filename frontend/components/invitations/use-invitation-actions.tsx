"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { MailX, Send } from "lucide-react"
import { z } from "zod"

import {
  FormAlert,
  showErrors,
  SubmitButton,
  TextareaField,
} from "@/components/forms/fields"
import type { Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { FormDialog } from "@/components/shared/form-dialog"
import { useResendInvitation, useRevokeInvitation } from "@/lib/api/invitations"
import type { Invitation } from "@/lib/api/models"
import { optionalText } from "@/lib/validation"

/** What an administrator can do to an invitation, given its status. */
export function useInvitationActions() {
  const resend = useResendInvitation()
  const [revoking, setRevoking] = React.useState<Invitation>()
  const [dialog, confirm] = useConfirm()

  function actionsFor(invitation: Invitation): Action[] {
    const { id, email, status } = invitation
    if (status !== "PENDING" && status !== "EXPIRED") return []
    return [
      {
        label: "Resend",
        icon: Send,
        shortcut: "R",
        onSelect: () =>
          confirm({
            icon: Send,
            title: `Send a new link to ${email}?`,
            description:
              "The previous link stops working, and the validity period starts again.",
            confirmLabel: "Resend",
            onConfirm: () => resend.mutate(id),
          }),
      },
      {
        label: "Revoke",
        icon: MailX,
        shortcut: "X",
        destructive: true,
        onSelect: () => setRevoking(invitation),
      },
    ]
  }

  const dialogs = (
    <>
      {dialog}
      {revoking ? (
        <RevokeForm
          invitation={revoking}
          onDone={() => setRevoking(undefined)}
        />
      ) : null}
    </>
  )
  return { dialogs, actionsFor }
}

const schema = z.object({ reason: optionalText(500) })

function RevokeForm({
  invitation,
  onDone,
}: {
  invitation: Invitation
  onDone: () => void
}) {
  const revoke = useRevokeInvitation()
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { reason: "" },
  })
  const { errors, isSubmitting, submitCount } = form.formState

  const submit = form.handleSubmit(async ({ reason }) => {
    try {
      await revoke.mutateAsync({
        id: invitation.id,
        reason: reason || undefined,
      })
      onDone()
    } catch (error) {
      showErrors(error, form.setError, ["reason"])
    }
  })

  return (
    <FormDialog
      title={`Revoke the invitation of ${invitation.email}?`}
      description="The link stops working immediately. You can invite this address again later."
      onSubmit={submit}
      onCancel={onDone}
      submit={
        <SubmitButton variant="destructive" pending={isSubmitting}>
          Revoke
        </SubmitButton>
      }
    >
      <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
      <TextareaField
        control={form.control}
        name="reason"
        label="Reason (optional)"
        description="Kept in the audit log."
        rows={3}
        maxLength={500}
      />
    </FormDialog>
  )
}
