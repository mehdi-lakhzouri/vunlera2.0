"use client"

import * as React from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  Archive,
  ArchiveRestore,
  Copy,
  KeyRound,
  Pencil,
  Power,
  PowerOff,
  RotateCcw,
  Trash2,
} from "lucide-react"
import { z } from "zod"

import { CredentialsDialog } from "@/components/auth-profiles/credentials"
import { AuthProfileForm } from "@/components/auth-profiles/profile-form"
import {
  FormAlert,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields"
import type { Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { FormDialog } from "@/components/shared/form-dialog"
import {
  useArchiveAuthProfile,
  useCreateAuthProfile,
  useDeleteAuthProfile,
  useDisableAuthProfile,
  useDuplicateAuthProfile,
  useEnableAuthProfile,
  useRestoreAuthProfile,
  useUnarchiveAuthProfile,
  useUpdateAuthProfile,
} from "@/lib/api/auth-profiles"
import type { AuthCapabilities, AuthProfile, Target } from "@/lib/api/models"

type OpenDialog =
  | { kind: "new" }
  | { kind: "edit" | "duplicate" | "credentials"; profile: AuthProfile }

/** The menu of a profile, in its row and its panel, with its dialogs. */
export function useProfileActions({
  target,
  capabilities,
  canEdit,
  canDelete,
  onCreated,
  onGone,
}: {
  target: Target
  capabilities: AuthCapabilities | undefined
  canEdit: boolean
  canDelete: boolean
  onCreated: (profile: AuthProfile) => void
  onGone: () => void
}) {
  const [open, setOpen] = React.useState<OpenDialog>()
  const [confirmation, confirm] = useConfirm()
  const create = useCreateAuthProfile()
  const update = useUpdateAuthProfile()
  const enable = useEnableAuthProfile()
  const disable = useDisableAuthProfile()
  const archive = useArchiveAuthProfile()
  const unarchive = useUnarchiveAuthProfile()
  const remove = useDeleteAuthProfile()
  const restore = useRestoreAuthProfile()

  function actionsFor(profile: AuthProfile): Action[] {
    if (profile.deletedAt) {
      return canDelete
        ? [
            {
              label: "Restore",
              icon: RotateCcw,
              shortcut: "R",
              onSelect: () => restore.mutate(profile),
            },
          ]
        : []
    }
    const deleteIt = () => remove.mutate(profile, { onSuccess: onGone })
    const deletion: Action[] = canDelete
      ? [
          {
            label: "Delete",
            icon: Trash2,
            shortcut: "Delete",
            destructive: true,
            onHold: deleteIt,
            onSelect: () =>
              confirm({
                icon: Trash2,
                title: `Delete ${profile.name}?`,
                description:
                  "It leaves the target at once. You can restore it from the deleted profiles.",
                confirmLabel: "Delete",
                destructive: true,
                onConfirm: deleteIt,
              }),
          },
        ]
      : []
    if (!canEdit) return deletion
    if (profile.archivedAt) {
      return [
        {
          label: "Unarchive",
          icon: ArchiveRestore,
          shortcut: "A",
          onSelect: () => unarchive.mutate(profile),
        },
        ...deletion,
      ]
    }
    return [
      {
        label: "Edit",
        icon: Pencil,
        shortcut: "E",
        onSelect: () => setOpen({ kind: "edit", profile }),
      },
      {
        label: profile.hasCredentials ? "Replace credentials" : "Add credentials",
        icon: KeyRound,
        shortcut: "C",
        onSelect: () => setOpen({ kind: "credentials", profile }),
      },
      {
        label: "Duplicate",
        icon: Copy,
        shortcut: "D",
        onSelect: () => setOpen({ kind: "duplicate", profile }),
      },
      profile.enabled
        ? {
            label: "Disable",
            icon: PowerOff,
            shortcut: "B",
            onSelect: () => disable.mutate(profile),
          }
        : {
            label: "Enable",
            icon: Power,
            shortcut: "B",
            onSelect: () => enable.mutate(profile),
          },
      {
        label: "Archive",
        icon: Archive,
        shortcut: "A",
        onSelect: () =>
          confirm({
            icon: Archive,
            title: `Archive ${profile.name}?`,
            description:
              "An archived profile is read-only and cannot be used. You can make it active again later.",
            confirmLabel: "Archive",
            onConfirm: () => archive.mutate(profile, { onSuccess: onGone }),
          }),
      },
      ...deletion,
    ]
  }

  const close = () => setOpen(undefined)
  const dialogs = (
    <>
      {open?.kind === "new" ? (
        <AuthProfileForm
          target={target}
          capabilities={capabilities}
          onClose={close}
          onSubmit={async (body) =>
            onCreated(
              await create.mutateAsync({
                place: { projectId: target.projectId, targetId: target.id },
                body,
              }),
            )
          }
        />
      ) : null}
      {open?.kind === "edit" ? (
        <AuthProfileForm
          target={target}
          profile={open.profile}
          capabilities={capabilities}
          onClose={close}
          onSubmit={(body) => update.mutateAsync({ path: open.profile, body })}
        />
      ) : null}
      {open?.kind === "credentials" ? (
        <CredentialsDialog profile={open.profile} onClose={close} />
      ) : null}
      {open?.kind === "duplicate" ? (
        <DuplicateDialog profile={open.profile} onClose={close} />
      ) : null}
      {confirmation}
    </>
  )

  return {
    dialogs,
    actionsFor,
    createProfile: () => setOpen({ kind: "new" }),
    changeCredentials: (profile: AuthProfile) =>
      setOpen({ kind: "credentials", profile }),
  }
}

const duplicateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required.")
    .max(120, "Use at most 120 characters."),
})

function DuplicateDialog({
  profile,
  onClose,
}: {
  profile: AuthProfile
  onClose: () => void
}) {
  const duplicate = useDuplicateAuthProfile()
  const form = useForm<z.infer<typeof duplicateSchema>>({
    resolver: zodResolver(duplicateSchema),
    defaultValues: { name: `${profile.name.slice(0, 113)} (copy)` },
  })
  const { errors, isSubmitting, submitCount } = form.formState

  const submit = form.handleSubmit(async ({ name }) => {
    try {
      await duplicate.mutateAsync({ path: profile, name })
      onClose()
    } catch (error) {
      showErrors(error, form.setError, ["name"])
    }
  })

  return (
    <FormDialog
      title={`Duplicate ${profile.name}`}
      description="The copy has the same settings, without the credentials, the script or the tests."
      onSubmit={submit}
      onCancel={onClose}
      submit={<SubmitButton pending={isSubmitting}>Duplicate</SubmitButton>}
    >
      <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
      <TextField
        control={form.control}
        name="name"
        icon={Pencil}
        label="Name of the copy"
        maxLength={120}
        autoComplete="off"
        autoFocus
      />
    </FormDialog>
  )
}
