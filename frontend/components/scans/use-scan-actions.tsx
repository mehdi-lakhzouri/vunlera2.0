"use client"

import { useRouter } from "next/navigation"
import { Archive, CirclePause, Copy, Eye, FilePen, Play } from "lucide-react"
import { toast } from "sonner"

import type { Action } from "@/components/shared/actions-menu"
import { useConfirm } from "@/components/shared/confirm-dialog"
import { newScanHref, scanHref } from "@/components/scans/scan-meta"
import { beforeStart } from "@/components/scans/start-confirmation"
import { errorMessage } from "@/lib/api/errors"
import type { ScanItem } from "@/lib/api/models"
import { isActive, useArchiveScan, useCancelScan, useStartScan } from "@/lib/api/scans"

/** Only what an action needs: a row and a page do not hold the same object. */
type Actionable = Pick<
  ScanItem,
  | "id"
  | "projectId"
  | "targetId"
  | "name"
  | "type"
  | "status"
  | "archivedAt"
  | "importedAt"
  | "apiImport"
>

/** The menu of a scan, in its row and on its page, with its dialogs. */
export function useScanActions() {
  const router = useRouter()
  const [dialogs, confirm] = useConfirm()
  const start = useStartScan()
  const cancel = useCancelScan()
  const archive = useArchiveScan()

  const askStart = (scan: Actionable) =>
    confirm({
      ...beforeStart(scan),
      onConfirm: () =>
        start.mutate(scan, {
          onSuccess: () => {
            toast.success("Scan started.")
            router.push(scanHref(scan))
          },
          onError: (error) =>
            void toast.error("The scan did not start.", {
              description: errorMessage(error),
            }),
        }),
    })

  const askStop = (scan: Actionable) =>
    confirm({
      icon: CirclePause,
      title: `Stop ${scan.name}?`,
      description:
        "ZAP finishes its current request, then stops. What it found so far is kept. A stopped scan cannot go on later.",
      confirmLabel: "Stop scan",
      onConfirm: () =>
        cancel.mutate(scan, {
          onSuccess: () => void toast.success("Stopping the scan."),
        }),
    })

  const askArchive = (scan: Actionable) =>
    confirm({
      icon: Archive,
      title: `Archive ${scan.name}?`,
      description:
        "It leaves the list, with its results. You find it again with the Archived filter.",
      confirmLabel: "Archive",
      onConfirm: () => archive.mutate(scan),
    })

  const open: (scan: Actionable) => Action = (scan) => ({
    label: "Open",
    icon: Eye,
    shortcut: "O",
    onSelect: () => router.push(scanHref(scan)),
  })

  /** What may be done to this scan now. The API decides. */
  function actionsFor(scan: Actionable, canEdit: boolean): Action[] {
    if (!canEdit) return []
    const actions: Action[] = []
    if (scan.status === "DRAFT" && !scan.archivedAt) {
      actions.push({
        label: "Finish the draft",
        icon: FilePen,
        shortcut: "F",
        onSelect: () => router.push(`${scanHref(scan)}/edit`),
      })
    }
    if (scan.status === "READY" && !scan.archivedAt) {
      actions.push({
        label: "Start scan",
        icon: Play,
        shortcut: "S",
        onSelect: () => askStart(scan),
      })
    }
    if (isActive(scan) && scan.status !== "CANCEL_REQUESTED") {
      actions.push({
        label: "Stop scan",
        icon: CirclePause,
        shortcut: "S",
        onSelect: () => askStop(scan),
      })
    }
    // Vunlera does not know how the ZAP of an imported report was set.
    if (!scan.importedAt) {
      actions.push({
        label: "Prepare a copy",
        icon: Copy,
        shortcut: "C",
        onSelect: () => router.push(newScanHref({ ...scan, from: scan.id })),
      })
    }
    if (!isActive(scan) && !scan.archivedAt) {
      actions.push({
        label: "Archive",
        icon: Archive,
        shortcut: "A",
        onSelect: () => askArchive(scan),
      })
    }
    return actions
  }

  return {
    dialogs,
    actionsFor,
    open,
    askStart,
    askStop,
    isStarting: start.isPending,
  }
}
