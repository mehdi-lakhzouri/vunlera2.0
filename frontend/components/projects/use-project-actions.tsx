"use client"

import * as React from "react"
import {
  Archive,
  ArchiveRestore,
  ArrowRightLeft,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react"

import {
  EditProjectDialog,
  TransferProjectDialog,
} from "@/components/projects/project-forms"
import type { Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import type { ProjectSummary } from "@/lib/api/models"
import {
  useArchiveProject,
  useArchiveProjects,
  useDeleteProject,
  useDeleteProjectPermanently,
  useDeleteProjects,
  useRestoreProject,
  useUnarchiveProject,
} from "@/lib/api/projects"
import { useSession } from "@/lib/auth/session"

/** What the user can do to a project, given its state. Only for administrators. */
export function useProjectActions({ onGone }: { onGone?: () => void } = {}) {
  const canManage = useSession().can("project:manage")
  const [form, setForm] = React.useState<{
    kind: "edit" | "transfer"
    project: ProjectSummary
  }>()
  const [dialog, confirm] = useConfirm()

  const archive = useArchiveProject()
  const archiveAll = useArchiveProjects()
  const unarchive = useUnarchiveProject()
  const remove = useDeleteProject()
  const removeAll = useDeleteProjects()
  const restore = useRestoreProject()
  const purge = useDeleteProjectPermanently()

  const archiveProjects = (projects: ProjectSummary[]) => {
    const [first] = projects
    const one = projects.length === 1
    confirm({
      title: `Archive ${one ? first.name : `${projects.length} projects`}?`,
      description:
        "An archived project is read-only. Its team is notified, and you can make it active again later.",
      confirmLabel: "Archive",
      onConfirm: () =>
        one
          ? archive.mutate(first.id)
          : archiveAll.mutate(projects.map(({ id }) => id)),
    })
  }

  const deleteProjects = (projects: ProjectSummary[]) => {
    const [first] = projects
    const one = projects.length === 1
    confirm({
      title: `Delete ${one ? first.name : `${projects.length} projects`}?`,
      description: `Its team loses access at once. You can restore ${one ? "it" : "them"} from the deleted projects.`,
      confirmLabel: "Delete",
      destructive: true,
      onConfirm: () =>
        one
          ? remove.mutate(first.id, { onSuccess: onGone })
          : removeAll.mutate(projects.map(({ id }) => id)),
    })
  }

  function actionsFor(project: ProjectSummary): Action[] {
    if (!canManage) return []
    const remove: Action = {
      label: "Delete",
      icon: Trash2,
      destructive: true,
      onSelect: () => deleteProjects([project]),
    }
    if (project.status === "ARCHIVED") {
      return [
        {
          label: "Unarchive",
          icon: ArchiveRestore,
          onSelect: () => unarchive.mutate(project.id),
        },
        remove,
      ]
    }
    return [
      {
        label: "Edit",
        icon: Pencil,
        onSelect: () => setForm({ kind: "edit", project }),
      },
      {
        label: "Transfer ownership",
        icon: ArrowRightLeft,
        onSelect: () => setForm({ kind: "transfer", project }),
      },
      {
        label: "Archive",
        icon: Archive,
        onSelect: () => archiveProjects([project]),
      },
      remove,
    ]
  }

  /** A deleted project looks like any other: only the list knows. */
  const actionsForDeleted = ({ id, name }: ProjectSummary): Action[] => [
    {
      label: "Restore",
      icon: RotateCcw,
      onSelect: () => restore.mutate(id),
    },
    {
      label: "Delete permanently",
      icon: Trash2,
      destructive: true,
      onSelect: () =>
        confirm({
          title: `Permanently delete ${name}?`,
          description:
            "The project and its memberships are erased. The audit log keeps its trace. This cannot be undone.",
          confirmLabel: "Delete permanently",
          destructive: true,
          onConfirm: () => purge.mutate(id),
        }),
    },
  ]

  const close = () => setForm(undefined)
  const dialogs = (
    <>
      {form?.kind === "edit" ? (
        <EditProjectDialog id={form.project.id} onClose={close} />
      ) : form ? (
        <TransferProjectDialog project={form.project} onClose={close} />
      ) : null}
      {dialog}
    </>
  )

  return {
    dialogs,
    canManage,
    actionsFor,
    actionsForDeleted,
    archiveProjects,
    deleteProjects,
  }
}
