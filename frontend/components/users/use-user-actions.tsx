"use client"

import * as React from "react"
import {
  KeyRound,
  Pencil,
  RotateCcw,
  ShieldOff,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
} from "lucide-react"

import type { Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import {
  ChangeRoleForm,
  EditUserForm,
  SuspendUsersForm,
} from "@/components/users/user-dialogs"
import type { UserSummary } from "@/lib/api/models"
import {
  useDeleteUser,
  useDeleteUserPermanently,
  useDeleteUsers,
  useReactivateUser,
  useResetUserMfa,
  useRestoreUser,
  useSendPasswordReset,
} from "@/lib/api/users"
import { useSession } from "@/lib/auth/session"

type Form =
  | { kind: "edit" | "role"; user: UserSummary }
  | { kind: "suspend"; users: UserSummary[] }

/** What an administrator can do to a user, given the state of the account. */
export function useUserActions({ onGone }: { onGone: () => void }) {
  const self = useSession().user?.userId
  const [form, setForm] = React.useState<Form>()
  const [dialog, confirm] = useConfirm()

  const reactivate = useReactivateUser()
  const sendReset = useSendPasswordReset()
  const resetMfa = useResetUserMfa()
  const remove = useDeleteUser()
  const removeAll = useDeleteUsers()
  const restore = useRestoreUser()
  const purge = useDeleteUserPermanently()

  function actionsFor(user: UserSummary): Action[] {
    const { id, name, email, status } = user
    // Their own account is managed from the profile and the settings.
    if (id === self) return []

    if (status === "DELETED") {
      return [
        {
          label: "Restore",
          icon: RotateCcw,
          shortcut: "R",
          onSelect: () => restore.mutate(id),
        },
        {
          label: "Delete permanently",
          icon: Trash2,
          shortcut: "Delete",
          destructive: true,
          onSelect: () =>
            confirm({
              icon: Trash2,
              title: `Permanently delete ${name}?`,
              description:
                "The account, its sessions, its memberships and its notifications are erased. The audit log keeps its trace. This cannot be undone.",
              confirmLabel: "Delete permanently",
              destructive: true,
              onConfirm: () => purge.mutate(id, { onSuccess: onGone }),
            }),
        },
      ]
    }

    return [
      {
        label: "Edit profile",
        icon: Pencil,
        shortcut: "E",
        onSelect: () => setForm({ kind: "edit", user }),
      },
      {
        label: "Change role",
        icon: UserCog,
        shortcut: "R",
        onSelect: () => setForm({ kind: "role", user }),
      },
      ...(status === "ACTIVE"
        ? [
            {
              label: "Send password reset",
              icon: KeyRound,
              shortcut: "P",
              onSelect: () =>
                confirm({
                  icon: KeyRound,
                  title: `Send a password reset link to ${name}?`,
                  description: `The link goes to ${email}. The current password works until a new one is chosen.`,
                  confirmLabel: "Send the link",
                  onConfirm: () => sendReset.mutate(id),
                }),
            },
          ]
        : []),
      ...(user.mfaEnabled
        ? [
            {
              label: "Reset second factors",
              icon: ShieldOff,
              shortcut: "F",
              onSelect: () =>
                confirm({
                  icon: ShieldOff,
                  title: `Remove the second factors of ${name}?`,
                  description:
                    "Their authenticator app, passkeys and recovery codes stop working, and they are signed out everywhere. Check their identity first.",
                  confirmLabel: "Reset second factors",
                  destructive: true,
                  onConfirm: () => resetMfa.mutate(id),
                }),
            },
          ]
        : []),
      status === "SUSPENDED"
        ? {
            label: "Reactivate",
            icon: UserCheck,
            shortcut: "A",
            onSelect: () => reactivate.mutate(id),
          }
        : {
            label: "Suspend",
            icon: UserX,
            shortcut: "S",
            destructive: true,
            onSelect: () => suspendUsers([user]),
          },
      {
        label: "Delete",
        icon: Trash2,
        shortcut: "Delete",
        destructive: true,
        onSelect: () => deleteUsers([user]),
        onHold: () => remove.mutate(id),
      },
    ]
  }

  const suspendUsers = (users: UserSummary[]) =>
    setForm({ kind: "suspend", users })

  const deleteUsers = (users: UserSummary[]) => {
    const [first] = users
    const one = users.length === 1
    confirm({
      icon: Trash2,
      title: `Delete ${one ? first.name : `${users.length} users`}?`,
      description: `${one ? "The account is" : "These accounts are"} signed out everywhere and can no longer sign in. You can restore ${one ? "it" : "them"} later.`,
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () =>
        one
          ? remove.mutate(first.id)
          : removeAll.mutate(users.map(({ id }) => id)),
    })
  }

  const close = () => setForm(undefined)
  const dialogs = (
    <>
      {form?.kind === "edit" ? (
        <EditUserForm user={form.user} onDone={close} />
      ) : form?.kind === "role" ? (
        <ChangeRoleForm user={form.user} onDone={close} />
      ) : form?.kind === "suspend" ? (
        <SuspendUsersForm users={form.users} onDone={close} />
      ) : null}
      {dialog}
    </>
  )

  return { dialogs, actionsFor, suspendUsers, deleteUsers, self }
}
