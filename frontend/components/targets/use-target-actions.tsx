"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { Archive, ArchiveRestore, Pencil, RotateCcw, Trash2 } from "lucide-react"

import type { Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { LoadError } from "@/components/shared/load-error"
import { TargetForm } from "@/components/targets/target-form"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import type { ProjectSummary, TargetSummary } from "@/lib/api/models"
import {
  useArchiveTarget,
  useArchiveTargets,
  useCreateTarget,
  useDeleteTarget,
  useDeleteTargetPermanently,
  useDeleteTargets,
  useProjectTarget,
  useRestoreTarget,
  useRestoreTargets,
  useUnarchiveTarget,
  useUpdateTarget,
} from "@/lib/api/targets"
import { useSession } from "@/lib/auth/session"

export const targetHref = ({
  projectId,
  id,
}: Pick<TargetSummary, "projectId" | "id">) => `/projects/${projectId}/targets/${id}`

/** How ZAP signs in to it. Not for a VIEWER. */
export const profilesHref = (target: Pick<TargetSummary, "projectId" | "id">) =>
  `${targetHref(target)}?tab=authentication`

/** Until the project is there. */
export const NO_RIGHT = {
  status: "DRAFT",
  isOwner: false,
  memberRole: null,
} as const

/**
 * What the user may do to the targets of a project. It mirrors the API, which
 * decides: an archived project is read-only for everyone.
 */
export function useTargetRights(
  project: Pick<ProjectSummary, "status" | "isOwner" | "memberRole">,
) {
  const isAdmin = useSession().can("target:manage")
  const open = project.status !== "ARCHIVED"
  return {
    canSeeDeleted: isAdmin,
    canEdit:
      open && (isAdmin || project.isOwner || project.memberRole === "PENTESTER"),
    canApprove: open && (isAdmin || project.isOwner),
    canDelete: open && isAdmin,
  }
}

/** The menu of a target, in its row and on its page, with its dialogs. */
export function useTargetActions({
  project,
  onGone,
}: {
  project: ProjectSummary
  onGone?: () => void
}) {
  const router = useRouter()
  const rights = useTargetRights(project)
  const [form, setForm] = React.useState<"new" | TargetSummary>()
  const [dialog, confirm] = useConfirm()

  const create = useCreateTarget()
  const archive = useArchiveTarget()
  const archiveAll = useArchiveTargets()
  const unarchive = useUnarchiveTarget()
  const remove = useDeleteTarget()
  const removeAll = useDeleteTargets()
  const restore = useRestoreTarget()
  const restoreAll = useRestoreTargets()
  const purge = useDeleteTargetPermanently()

  const deleteTarget = (target: TargetSummary) =>
    remove.mutate(target, { onSuccess: onGone })

  const archiveTargets = (targets: TargetSummary[]) => {
    const [first] = targets
    const one = targets.length === 1
    confirm({
      icon: Archive,
      title: `Archive ${one ? first.name : `${targets.length} targets`}?`,
      description:
        "An archived target is read-only and cannot be tested. You can make it active again later.",
      confirmLabel: "Archive",
      onConfirm: () =>
        one ? archive.mutate(first) : archiveAll.mutate(targets),
    })
  }

  const deleteTargets = (targets: TargetSummary[]) => {
    const [first] = targets
    const one = targets.length === 1
    confirm({
      icon: Trash2,
      title: `Delete ${one ? first.name : `${targets.length} targets`}?`,
      description: one
        ? "It leaves the project at once. You can restore it from the deleted targets."
        : "They leave the project at once. You can restore them from the deleted targets.",
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () => (one ? deleteTarget(first) : removeAll.mutate(targets)),
    })
  }

  function actionsFor(target: TargetSummary): Action[] {
    const { canEdit, canDelete } = rights
    const deletion: Action[] = canDelete
      ? [
          {
            label: "Delete",
            icon: Trash2,
            shortcut: "Delete",
            destructive: true,
            onHold: () => deleteTarget(target),
            onSelect: () => deleteTargets([target]),
          },
        ]
      : []
    if (!canEdit) return deletion
    if (target.status === "ARCHIVED") {
      return [
        {
          label: "Unarchive",
          icon: ArchiveRestore,
          shortcut: "A",
          onSelect: () => unarchive.mutate(target),
        },
        ...deletion,
      ]
    }
    return [
      {
        label: "Edit",
        icon: Pencil,
        shortcut: "E",
        onSelect: () => setForm(target),
      },
      {
        label: "Archive",
        icon: Archive,
        shortcut: "A",
        onSelect: () => archiveTargets([target]),
      },
      ...deletion,
    ]
  }

  const actionsForDeleted = (target: TargetSummary): Action[] =>
    rights.canDelete
      ? [
          {
            label: "Restore",
            icon: RotateCcw,
            shortcut: "R",
            onSelect: () => restore.mutate(target),
          },
          {
            label: "Delete permanently",
            icon: Trash2,
            shortcut: "Delete",
            destructive: true,
            onSelect: () =>
              confirm({
                icon: Trash2,
                title: `Permanently delete ${target.name}?`,
                description:
                  "The target and its scope are erased. The audit log keeps its trace. This cannot be undone.",
                confirmLabel: "Delete permanently",
                destructive: true,
                onConfirm: () => purge.mutate(target),
              }),
          },
        ]
      : []

  const close = () => setForm(undefined)
  const dialogs = (
    <>
      {form === "new" ? (
        <TargetForm
          title="New target"
          description={`An application to test in ${project.name}.`}
          submitLabel="Create target"
          onClose={close}
          onSubmit={async (body) => {
            const target = await create.mutateAsync({
              projectId: project.id,
              body,
            })
            router.push(targetHref(target))
          }}
        />
      ) : form ? (
        <EditTargetDialog target={form} onClose={close} />
      ) : null}
      {dialog}
    </>
  )

  return {
    ...rights,
    dialogs,
    actionsFor,
    actionsForDeleted,
    archiveTargets,
    deleteTargets,
    restoreTargets: (targets: TargetSummary[]) => restoreAll.mutate(targets),
    createTarget: () => setForm("new"),
  }
}

/** The list only has a summary: the scope is loaded first. */
function EditTargetDialog({
  target: { projectId, id },
  onClose,
}: {
  target: TargetSummary
  onClose: () => void
}) {
  const { data: target, error, refetch } = useProjectTarget({ projectId, id })
  const update = useUpdateTarget()

  if (!target) {
    return (
      <Dialog open onOpenChange={onClose}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit target</DialogTitle>
            <DialogDescription>Loading its details…</DialogDescription>
          </DialogHeader>
          {error ? (
            <LoadError error={error} onRetry={() => void refetch()} />
          ) : (
            <Skeleton className="h-64 rounded-2xl" />
          )}
        </DialogContent>
      </Dialog>
    )
  }
  return (
    <TargetForm
      target={target}
      title={`Edit ${target.name}`}
      description="Everyone in the project sees these details."
      submitLabel="Save changes"
      onClose={onClose}
      onSubmit={(body) => update.mutateAsync({ projectId, id, body })}
    />
  )
}
