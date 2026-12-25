import * as React from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"

import { scanHref } from "@/components/scans/scan-meta"
import { errorMessage } from "@/lib/api/errors"
import type { Scan, ScanOptions } from "@/lib/api/models"
import {
  useCreateScan,
  useStartScan,
  useUpdateScan,
  useValidateScan,
} from "@/lib/api/scans"
import { toScanBody, type ScanValues } from "@/lib/scan-values"

/** How far to go. Each one includes those before it. */
export type Goal = "draft" | "validate" | "start"

const DONE: Record<Goal, string> = {
  draft: "Draft saved.",
  validate: "Scan ready. Start it when you want.",
  start: "Scan started.",
}

/**
 * Saves, validates and starts, then opens the page of the scan. What was refused
 * is thrown to the form, which stays open.
 */
export function useSaveScan(draft: Scan | undefined, options: ScanOptions) {
  const router = useRouter()
  const create = useCreateScan()
  const update = useUpdateScan()
  const validate = useValidateScan()
  const start = useStartScan()
  // A validation that was refused leaves a draft: trying again must not make another.
  const saved = React.useRef(draft)

  return async (values: ScanValues, goal: Goal) => {
    if (!values.project || !values.target) return
    const place = { projectId: values.project.id, targetId: values.target.id }
    const body = toScanBody(values, options)
    const former = saved.current?.targetId === place.targetId && saved.current

    const scan = await (former
      ? update.mutateAsync({ path: former, body })
      : create.mutateAsync({ place, body }))
    saved.current = scan
    if (goal !== "draft") await validate.mutateAsync(scan)
    if (goal === "start") {
      try {
        await start.mutateAsync(scan)
      } catch (error) {
        // It is validated, so that this form can no longer change it.
        toast.warning("The scan is ready, but it did not start.", {
          description: errorMessage(error),
        })
        return router.push(scanHref(scan))
      }
    }
    toast.success(DONE[goal])
    router.push(scanHref(scan))
  }
}
