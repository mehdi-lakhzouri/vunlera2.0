"use client"

import Link from "next/link"
import { Plus } from "lucide-react"

import { useListState } from "@/components/data-table/use-list-state"
import { ImportReport } from "@/components/scans/list/import-report"
import {
  ScansTable,
  type ScanListFilters,
  type ScanSort,
} from "@/components/scans/list/scans-table"
import { newScanHref } from "@/components/scans/scan-meta"
import { Button } from "@/components/ui/button"
import type { Target } from "@/lib/api/models"

/** The scans of one target, on its page. */
export function TargetScans({
  target,
  canCreate,
}: {
  target: Target
  canCreate: boolean
}) {
  const place = { projectId: target.projectId, targetId: target.id }
  const list = useListState<ScanListFilters, ScanSort>({
    sort: { by: "createdAt", order: "desc" },
    filters: {
      project: undefined,
      target: undefined,
      type: undefined,
      preset: undefined,
      status: undefined,
    },
  })
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          ZAP explores the application, then analyses its answers or attacks it.
        </p>
        {canCreate ? (
          <div className="flex flex-wrap gap-2">
            <ImportReport target={target} size="sm" />
            <Button size="sm" asChild>
              <Link href={newScanHref(place)}>
                <Plus data-icon="inline-start" /> New scan
              </Link>
            </Button>
          </div>
        ) : null}
      </div>
      <ScansTable list={list} place={place} canCreate={canCreate} />
    </>
  )
}
