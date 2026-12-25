"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Plus, ScanLine } from "lucide-react"

import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import type { useListState } from "@/components/data-table/use-list-state"
import type { View } from "@/components/data-table/view-toggle"
import { ProjectPicker, TargetPicker } from "@/components/forms/search-select"
import { ScanCard } from "@/components/scans/list/scan-card"
import { ResultsCell, RunCell, StatusCell } from "@/components/scans/list/scan-cells"
import {
  groupFilter,
  groupLabel,
  SCAN_GROUPS,
  type ScanGroup,
} from "@/components/scans/list/scan-groups"
import {
  newScanHref,
  originOf,
  PRESET_VALUES,
  PRESETS,
  scanHref,
  TYPE_VALUES,
  TYPES,
} from "@/components/scans/scan-meta"
import { useScanActions } from "@/components/scans/use-scan-actions"
import { ActionsMenu } from "@/components/shared/actions-menu"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { targetHref } from "@/components/targets/use-target-actions"
import { Button } from "@/components/ui/button"
import type { ScanPreset, ScanSearchItem, ScanType } from "@/lib/api/models"
import { useProject } from "@/lib/api/projects"
import { useScans, type ScanFilters } from "@/lib/api/scans"
import { useProjectTarget } from "@/lib/api/targets"

export type ScanListFilters = {
  project: string | undefined
  target: string | undefined
  type: ScanType | undefined
  preset: ScanPreset | undefined
  status: ScanGroup | undefined
}
export type ScanSort = NonNullable<ScanFilters["sortBy"]>
type List = ReturnType<typeof useListState<ScanListFilters, ScanSort>>

const SORTABLE: ScanSort[] = ["name", "startedAt", "createdAt"]

/** The scans that one can open, or those of one target. */
export function ScansTable({
  list,
  place,
  view = "table",
  canCreate,
}: {
  list: List
  /** One target: neither its name nor its project is repeated in every row. */
  place?: { projectId: string; targetId: string }
  view?: View
  canCreate: boolean
}) {
  const router = useRouter()
  const { dialogs, actionsFor, open } = useScanActions()
  const { project, target, status, ...params } = list.params
  const query = useScans({
    ...params,
    ...groupFilter(status),
    projectId: place?.projectId ?? project,
    targetId: place?.targetId ?? target,
    sortBy: list.sort?.by,
    sortOrder: list.sort?.order,
  })
  const actions = (scan: ScanSearchItem) => [
    open(scan),
    ...actionsFor(scan, scan.canEdit),
  ]

  const shared = {
    label: "Scans",
    query,
    list,
    getRowId: ({ id }: ScanSearchItem) => id,
    searchLabel: "Search by name",
    filters: <Filters list={list} withPlace={!place} />,
    empty: {
      icon: ScanLine,
      title: "No scan yet",
      description: canCreate
        ? "Prepare the first one: what to scan, how far, then a last check before it starts."
        : "The pentesters of the project prepare and start the scans.",
      children: canCreate ? (
        <Button size="sm" asChild>
          <Link href={newScanHref(place)}>
            <Plus data-icon="inline-start" /> New scan
          </Link>
        </Button>
      ) : undefined,
    },
  }

  return (
    <>
      {view === "cards" ? (
        <DataCards {...shared}>
          {(scan) => <ScanCard scan={scan} actions={actions(scan)} />}
        </DataCards>
      ) : (
        <DataTable
          {...shared}
          columns={columnsOf(actions, !place)}
          sortable={SORTABLE}
          onRowClick={(scan) => router.push(scanHref(scan))}
        />
      )}
      {dialogs}
    </>
  )
}

function columnsOf(
  actions: (
    scan: ScanSearchItem,
  ) => React.ComponentProps<typeof ActionsMenu>["actions"],
  withPlace: boolean,
): Column<ScanSearchItem>[] {
  const place: Column<ScanSearchItem> = {
    id: "target",
    header: "Target",
    cell: ({ row: { original: scan } }) => (
      <RowTitle
        title={scan.targetName}
        subtitle={scan.projectName}
        href={targetHref({ projectId: scan.projectId, id: scan.targetId })}
      />
    ),
  }
  return [
    {
      id: "name",
      header: "Scan",
      enableHiding: false,
      cell: ({ row: { original: scan } }) => {
        const { icon: Icon, label } = TYPES[scan.type]
        return (
          <RowTitle
            title={scan.name}
            subtitle={`${label} · ${originOf(scan)}`}
            href={scanHref(scan)}
            media={
              <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                <Icon className="size-4" aria-hidden="true" />
              </span>
            }
          />
        )
      },
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <StatusCell scan={row.original} />,
    },
    ...(withPlace ? [place] : []),
    {
      id: "results",
      header: "Results",
      cell: ({ row }) => <ResultsCell scan={row.original} />,
    },
    {
      id: "startedAt",
      header: "Run",
      cell: ({ row }) => <RunCell scan={row.original} />,
    },
    {
      id: "createdAt",
      header: "Created",
      cell: ({ row: { original: scan } }) => (
        <div className="flex max-w-40 flex-col">
          <DateCell value={scan.createdAt} />
          <span className="truncate text-xs text-muted-foreground">
            {scan.creator ? `by ${scan.creator.name}` : "by a deleted account"}
          </span>
        </div>
      ),
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original: scan } }) => (
        <div className="text-right">
          <ActionsMenu label={`Actions for ${scan.name}`} actions={actions(scan)} />
        </div>
      ),
    },
  ]
}

function Filters({ list, withPlace }: { list: List; withPlace: boolean }) {
  const { filters, setFilter } = list
  return (
    <>
      {withPlace ? <PlaceFilters list={list} /> : null}
      <FilterSelect
        label="Status"
        all="All statuses"
        options={SCAN_GROUPS}
        value={filters.status}
        onChange={(value) => setFilter("status", value)}
        format={groupLabel}
      />
      <FilterSelect
        label="Type"
        all="All types"
        options={TYPE_VALUES}
        value={filters.type}
        onChange={(value) => setFilter("type", value)}
        format={(value) => TYPES[value].label}
      />
      <FilterSelect
        label="Preset"
        all="All presets"
        options={PRESET_VALUES}
        value={filters.preset}
        onChange={(value) => setFilter("preset", value)}
        format={(value) => PRESETS[value].label}
      />
    </>
  )
}

/** The address only holds identifiers: the names come from the API. */
function PlaceFilters({ list }: { list: List }) {
  const { project: projectId, target: targetId } = list.filters
  const project = useProject(projectId ?? "", !!projectId)
  const target = useProjectTarget(
    { projectId: projectId ?? "", id: targetId ?? "" },
    !!projectId && !!targetId,
  )
  return (
    <>
      <div className="w-52 max-sm:w-full">
        <ProjectPicker
          aria-label="Project"
          placeholder="All projects"
          clearable
          value={projectId ? { id: projectId, label: project.data?.name ?? "…" } : null}
          onChange={(option) => {
            list.setFilter("project", option?.id)
            list.setFilter("target", undefined)
          }}
        />
      </div>
      {projectId ? (
        <div className="w-52 max-sm:w-full">
          <TargetPicker
            aria-label="Target"
            placeholder="All targets"
            clearable
            projectId={projectId}
            value={targetId ? { id: targetId, label: target.data?.name ?? "…" } : null}
            onChange={(option) => list.setFilter("target", option?.id)}
          />
        </div>
      ) : null}
    </>
  )
}
