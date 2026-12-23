"use client"

import { useRouter } from "next/navigation"
import { Archive, Crosshair, Eye, Plus, RotateCcw, Trash2 } from "lucide-react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { ActionsMenu } from "@/components/shared/actions-menu"
import {
  EnvironmentBadge,
  ScopeStatusBadge,
  TargetStatusBadge,
} from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import {
  targetHref,
  useTargetActions,
} from "@/components/targets/use-target-actions"
import { Button } from "@/components/ui/button"
import type {
  ProjectSummary,
  TargetEnvironment,
  TargetScopeStatus,
  TargetStatus,
  TargetSummary,
} from "@/lib/api/models"
import { useTargets, type TargetFilters } from "@/lib/api/targets"
import { ENVIRONMENTS } from "@/lib/target-values"

/** Deleted targets are another list, for administrators. */
type StatusFilter = TargetStatus | "DELETED"

type Filters = {
  scopeStatus: TargetScopeStatus | undefined
  environment: TargetEnvironment | undefined
  status: StatusFilter | undefined
}
type SortField = NonNullable<TargetFilters["sortBy"]>

const SORTABLE: SortField[] = ["name", "updatedAt"]
const STATUSES: StatusFilter[] = ["ACTIVE", "ARCHIVED"]
const SCOPE_STATUSES: TargetScopeStatus[] = ["PENDING_APPROVAL", "APPROVED"]

/** The targets of one project. `key` it by project: its filters are its own. */
export function TargetsTable({ project }: { project: ProjectSummary }) {
  const router = useRouter()
  const {
    canEdit,
    canDelete,
    canSeeDeleted,
    dialogs,
    actionsFor,
    actionsForDeleted,
    archiveTargets,
    deleteTargets,
    restoreTargets,
    createTarget,
  } = useTargetActions({ project })

  const list = useListState<Filters, SortField>({
    filters: { scopeStatus: undefined, environment: undefined, status: undefined },
    sort: { by: "updatedAt", order: "desc" },
  })
  const { status, ...params } = list.params
  const deleted = status === "DELETED"
  const query = useTargets(project.id, {
    ...params,
    status: deleted ? undefined : status,
    deleted: deleted || undefined,
    sortBy: list.sort?.by,
    sortOrder: list.sort?.order,
  })
  const open = (target: TargetSummary) => router.push(targetHref(target))

  const columns: Column<TargetSummary>[] = [
    {
      id: "name",
      header: "Target",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.name}
          subtitle={original.baseUrl}
          mono
          media={
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <Crosshair className="size-4" aria-hidden="true" />
            </span>
          }
          href={deleted ? undefined : targetHref(original)}
        />
      ),
    },
    {
      id: "scope",
      header: "Scope",
      cell: ({ row }) => <ScopeStatusBadge value={row.original.scopeStatus} />,
    },
    {
      id: "environment",
      header: "Environment",
      cell: ({ row }) => <EnvironmentBadge value={row.original.environment} />,
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <TargetStatusBadge value={row.original.status} />,
    },
    {
      id: "updatedAt",
      header: "Updated",
      cell: ({ row }) => <DateCell value={row.original.updatedAt} />,
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original } }) => (
        <div className="text-right">
          <ActionsMenu
            label={`Actions for ${original.name}`}
            actions={
              deleted
                ? actionsForDeleted(original)
                : [
                    {
                      label: "Open",
                      icon: Eye,
                      shortcut: "O",
                      onSelect: () => open(original),
                    },
                    ...actionsFor(original),
                  ]
            }
          />
        </div>
      ),
    },
  ]

  /** What can be done to the selected targets at once. */
  const bulkActions = (targets: TargetSummary[]) => {
    if (deleted) {
      return (
        <Button
          variant="outline"
          size="sm"
          className="h-9"
          onClick={() => restoreTargets(targets)}
        >
          <RotateCcw className="size-4" /> Restore
        </Button>
      )
    }
    const active = targets.filter((target) => target.status === "ACTIVE")
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          className="h-9"
          disabled={active.length === 0}
          onClick={() => archiveTargets(active)}
        >
          <Archive className="size-4" /> Archive
        </Button>
        {canDelete ? (
          <Button
            variant="destructive"
            size="sm"
            className="h-9"
            onClick={() => deleteTargets(targets)}
          >
            <Trash2 className="size-4" /> Delete
          </Button>
        ) : null}
      </>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          No test runs on a target before its scope is approved.
        </p>
        {canEdit ? (
          <Button size="sm" onClick={createTarget}>
            <Plus className="size-4" /> New target
          </Button>
        ) : null}
      </div>
      <DataTable
        label="Targets"
        columns={columns}
        getRowId={({ id }) => id}
        query={query}
        list={list}
        sortable={SORTABLE}
        searchLabel="Search by name or address"
        onRowClick={open}
        canOpenRow={() => !deleted}
        bulkActions={
          (deleted ? canDelete : canEdit) ? bulkActions : undefined
        }
        filters={
          <>
            <FilterSelect
              label="Scope"
              all="All scopes"
              options={SCOPE_STATUSES}
              value={list.filters.scopeStatus}
              onChange={(value) => list.setFilter("scopeStatus", value)}
            />
            <FilterSelect
              label="Environment"
              all="All environments"
              options={ENVIRONMENTS}
              value={list.filters.environment}
              onChange={(value) => list.setFilter("environment", value)}
            />
            <FilterSelect
              label="Status"
              all="All statuses"
              options={canSeeDeleted ? [...STATUSES, "DELETED"] : STATUSES}
              value={list.filters.status}
              onChange={(value) => list.setFilter("status", value)}
            />
          </>
        }
        empty={{
          icon: Crosshair,
          title: "No targets yet",
          description: canEdit
            ? "Add the first application of this project: its address, then what may be tested."
            : "The project's pentesters declare the applications to test here.",
        }}
      />
      {dialogs}
    </div>
  )
}
