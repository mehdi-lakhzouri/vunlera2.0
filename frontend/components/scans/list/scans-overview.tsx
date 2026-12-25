"use client"

import * as React from "react"
import Link from "next/link"
import { CircleCheck, CircleX, Plus, Radio, Rocket } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { useListState } from "@/components/data-table/use-list-state"
import { ViewToggle } from "@/components/data-table/view-toggle"
import { ImportReport } from "@/components/scans/list/import-report"
import { LiveScan } from "@/components/scans/list/live-scan"
import {
  SCAN_GROUPS,
  statusesOf,
  type ScanGroup,
} from "@/components/scans/list/scan-groups"
import {
  ScansTable,
  type ScanListFilters,
  type ScanSort,
} from "@/components/scans/list/scans-table"
import { newScanHref, PRESET_VALUES, TYPE_VALUES } from "@/components/scans/scan-meta"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { ZapSummary } from "@/components/zap/zap-summary"
import { useAddressed, useKeepAddress } from "@/hooks/use-address"
import { isAiUnavailable } from "@/lib/api/ai"
import { useScanCount, useScans } from "@/lib/api/scans"
import { useSession } from "@/lib/auth/session"
import { SCANS_PAGE } from "@/lib/navigation"

const VIEWS = ["table", "cards"] as const

/** Every scan that one can open, whatever its project. */
export function ScansOverview() {
  const canCreate = useSession().user?.role !== "VIEWER"
  const asked = useAddressed()
  const [view, setView] = React.useState(asked.oneOf("view", VIEWS) ?? "table")
  const list = useListState<ScanListFilters, ScanSort>({
    search: asked.text("search"),
    sort: { by: "createdAt", order: "desc" },
    filters: {
      project: asked.text("project"),
      // Only reached through its project.
      target: asked.text("project") && asked.text("target"),
      type: asked.oneOf("type", TYPE_VALUES),
      preset: asked.oneOf("preset", PRESET_VALUES),
      status: asked.oneOf("status", SCAN_GROUPS),
    },
  })
  useKeepAddress(SCANS_PAGE, undefined, {
    view: view === "table" ? undefined : view,
    search: list.params.search,
    ...list.filters,
  })
  const { project: projectId, target: targetId } = list.filters
  const running = useScans({ status: statusesOf("running"), limit: 1 })
  const live = running.data?.data[0]
  // Every part of the page would say the same.
  const isDown = !running.data && isAiUnavailable(running.error)

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Scans"
        description="What ZAP explores, analyses and attacks, for every project you work on."
      >
        <ViewToggle value={view} onChange={setView} />
        {canCreate ? (
          <>
            <ImportReport />
            <Button asChild>
              <Link href={newScanHref({ projectId, targetId })}>
                <Plus data-icon="inline-start" /> New scan
              </Link>
            </Button>
          </>
        ) : null}
      </PageHeader>
      {isDown ? (
        <AiLoadError error={running.error} onRetry={() => void running.refetch()} />
      ) : (
        <>
          <ZapSummary />
          {live ? <LiveScan scan={live} /> : null}
          <Counts
            running={running.data?.meta.pagination?.total}
            loading={running.isPending}
            group={list.filters.status}
            onGroup={(group) => list.setFilter("status", group)}
          />
          <ScansTable list={list} view={view} canCreate={canCreate} />
        </>
      )}
    </div>
  )
}

/** Each figure is a filter of the list. */
function Counts({
  running,
  loading,
  group,
  onGroup,
}: {
  running: number | undefined
  loading: boolean
  group: ScanGroup | undefined
  onGroup: (group: ScanGroup | undefined) => void
}) {
  const ready = useScanCount(statusesOf("ready"), running)
  const completed = useScanCount(statusesOf("completed"), running)
  const failed = useScanCount(statusesOf("failed"), running)
  const press = (value: ScanGroup) => ({
    pressed: group === value,
    onPress: () => onGroup(group === value ? undefined : value),
  })
  return (
    <KpiRow className="md:grid-cols-4 xl:grid-cols-4">
      <Kpi
        title="In progress"
        icon={Radio}
        value={running}
        loading={loading}
        description="ZAP runs one at a time"
        {...press("running")}
      />
      <Kpi
        title="Ready to start"
        icon={Rocket}
        value={ready.data}
        loading={ready.isPending}
        description="Validated, waiting for you"
        {...press("ready")}
      />
      <Kpi
        title="Completed"
        icon={CircleCheck}
        value={completed.data}
        loading={completed.isPending}
        description="Every step ended"
        {...press("completed")}
      />
      <Kpi
        title="Failed or out of time"
        icon={CircleX}
        tone="warning"
        value={failed.data}
        loading={failed.isPending}
        description="Each one says what to do"
        {...press("failed")}
      />
    </KpiRow>
  )
}
