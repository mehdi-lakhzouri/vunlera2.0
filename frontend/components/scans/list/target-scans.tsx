"use client"

import Link from "next/link"
import { Plus } from "lucide-react"

import { useListState } from "@/components/data-table/use-list-state"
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
  target: { id: targetId, projectId },
  canCreate,
}: {
  target: Target
  canCreate: boolean
}) {
  const place = { projectId, targetId }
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
          ZAP explores the application, then analyses its answers.
        </p>
        {canCreate ? (
          <Button size="sm" asChild>
            <Link href={newScanHref(place)}>
              <Plus data-icon="inline-start" /> New scan
            </Link>
          </Button>
        ) : null}
      </div>
      <ScansTable list={list} place={place} canCreate={canCreate} />
    </>
  )
}
