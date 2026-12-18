"use client"

import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import type { ReportStatus } from "@/lib/api/types"

/**
 * Status badge for a real report row.
 *
 * Separate from the legacy `ReportStatusBadge` in `shared/severity-badge.tsx`,
 * which was built for the mocked page's lowercase statuses and does not know
 * about the phases the backend actually reports.
 */
const CONFIG: Record<ReportStatus, { label: string; className: string }> = {
  QUEUED: {
    label: "Queued",
    className: "bg-muted text-muted-foreground border-border",
  },
  ASSEMBLING: {
    label: "Collecting findings",
    className: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  },
  // Named for what it is waiting on, not for an internal state: this is the
  // phase that can take minutes, and "Generating explanations" tells the user
  // why nothing is happening.
  EXPLAINING: {
    label: "Generating explanations",
    className: "bg-violet-500/10 text-violet-600 border-violet-500/30",
  },
  RENDERING: {
    label: "Rendering",
    className: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  },
  READY: {
    label: "Ready",
    className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/30",
  },
  FAILED: {
    label: "Failed",
    className: "bg-red-500/10 text-red-600 border-red-500/30",
  },
  EXPIRED: {
    label: "Expired",
    className: "bg-amber-500/10 text-amber-700 border-amber-500/30",
  },
}

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  const config = CONFIG[status] ?? CONFIG.QUEUED
  return (
    <Badge variant="outline" className={cn("text-xs", config.className)}>
      {config.label}
    </Badge>
  )
}
