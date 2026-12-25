import type { ScanFilters } from "@/lib/api/scans"
import { ACTIVE_STATUSES } from "@/lib/api/scans"
import type { ScanStatus } from "@/lib/api/models"

/**
 * The ten statuses of the API, as one looks for a scan. Only the filter groups
 * them: a scan always shows its own.
 */
const GROUPS = {
  running: { label: "In progress", status: [...ACTIVE_STATUSES] },
  draft: { label: "Drafts", status: ["DRAFT"] },
  ready: { label: "Ready to start", status: ["READY"] },
  completed: { label: "Completed", status: ["COMPLETED"] },
  failed: { label: "Failed or out of time", status: ["FAILED", "TIMEOUT"] },
  stopped: { label: "Stopped", status: ["CANCELLED"] },
  archived: { label: "Archived", status: [] },
} satisfies Record<string, { label: string; status: ScanStatus[] }>

export type ScanGroup = keyof typeof GROUPS
export const SCAN_GROUPS = Object.keys(GROUPS) as ScanGroup[]

export const groupLabel = (group: ScanGroup) => GROUPS[group].label
export const statusesOf = (group: ScanGroup): ScanStatus[] => GROUPS[group].status

/** What the API is asked for. Archived scans are another list. */
export const groupFilter = (
  group: ScanGroup | undefined,
): Pick<ScanFilters, "status" | "archived"> =>
  !group
    ? {}
    : group === "archived"
      ? { archived: true }
      : { status: statusesOf(group) }
