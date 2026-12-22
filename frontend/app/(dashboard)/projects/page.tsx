"use client"

import * as React from "react"
import {
  Archive,
  Eye,
  FolderKanban,
  FolderOpen,
  LayoutGrid,
  Plus,
  Table2,
  Trash2,
} from "lucide-react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { ListToolbar } from "@/components/data-table/list-toolbar"
import { TablePagination } from "@/components/data-table/table-pagination"
import { useListState } from "@/components/data-table/use-list-state"
import { placeIn, ProjectCards, Tags } from "@/components/projects/project-cards"
import { CreateProjectDialog } from "@/components/projects/project-forms"
import { ProjectSheet } from "@/components/projects/project-sheet"
import { useProjectActions } from "@/components/projects/use-project-actions"
import { ActionsMenu } from "@/components/shared/actions-menu"
import {
  ProjectPriorityBadge,
  ProjectStatusBadge,
  ProjectVisibilityBadge,
} from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { PageHeader } from "@/components/shared/page-header"
import { Button } from "@/components/ui/button"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useTarget } from "@/hooks/use-target"
import type {
  ProjectPriority,
  ProjectStatus,
  ProjectSummary,
  ProjectVisibility,
} from "@/lib/api/models"
import { useProjects, type ProjectFilters } from "@/lib/api/projects"
import { PRIORITIES, VISIBILITIES } from "@/lib/project-values"
import { returnFocusTo } from "@/lib/utils"

/** Deleted projects are another list, for administrators. */
type StatusFilter = ProjectStatus | "DELETED"

const STATUSES: StatusFilter[] = ["DRAFT", "ACTIVE", "ARCHIVED"]

type Filters = {
  status: StatusFilter | undefined
  priority: ProjectPriority | undefined
  visibility: ProjectVisibility | undefined
}
type SortField = NonNullable<ProjectFilters["sortBy"]>

const SORTABLE: SortField[] = ["name", "createdAt", "updatedAt"]

export default function ProjectsPage() {
  const details = useTarget<ProjectSummary>()
  const detailsTrigger = React.useRef<Element | null>(null)
  const [view, setView] = React.useState("table")
  const [creating, setCreating] = React.useState(false)
  const {
    dialogs,
    canManage,
    actionsFor,
    actionsForDeleted,
    archiveProjects,
    deleteProjects,
  } = useProjectActions({ onGone: details.close })

  const list = useListState<Filters, SortField>({
    filters: { status: undefined, priority: undefined, visibility: undefined },
    sort: { by: "updatedAt", order: "desc" },
  })
  const { status, ...params } = list.params
  const deleted = status === "DELETED"
  const query = useProjects({
    ...params,
    status: status === "DELETED" ? undefined : status,
    deleted: deleted || undefined,
    sortBy: list.sort?.by,
    sortOrder: list.sort?.order,
  })

  const canOpen = (project: ProjectSummary) =>
    !deleted && (canManage || placeIn(project) !== null)
  const actions = deleted ? actionsForDeleted : actionsFor
  const openDetails = (project: ProjectSummary) => {
    detailsTrigger.current = document.activeElement
    details.show(project)
  }

  const columns: Column<ProjectSummary>[] = [
    {
      id: "name",
      header: "Project",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.name}
          subtitle={original.slug}
          mono
          media={
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground">
              <FolderKanban className="size-4" aria-hidden="true" />
            </span>
          }
          onOpen={canOpen(original) ? () => openDetails(original) : undefined}
        />
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <ProjectStatusBadge value={row.original.status} />,
    },
    {
      id: "priority",
      header: "Priority",
      cell: ({ row }) => <ProjectPriorityBadge value={row.original.priority} />,
    },
    {
      id: "visibility",
      header: "Visibility",
      cell: ({ row }) => (
        <ProjectVisibilityBadge value={row.original.visibility} />
      ),
    },
    {
      id: "place",
      header: "Your role",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {placeIn(row.original) ?? "Not a member"}
        </span>
      ),
    },
    {
      id: "tags",
      header: "Tags",
      cell: ({ row }) => <Tags tags={row.original.tags} />,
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
            actions={[
              ...(canOpen(original)
                ? [{
                    label: "View details",
                    icon: Eye,
                    shortcut: "V",
                    onSelect: () => openDetails(original),
                  }]
                : []),
              ...actions(original),
            ]}
          />
        </div>
      ),
    },
  ]

  const filters = (
    <>
      <FilterSelect
        label="Status"
        all="All statuses"
        options={canManage ? [...STATUSES, "DELETED"] : STATUSES}
        value={list.filters.status}
        onChange={(value) => list.setFilter("status", value)}
      />
      <FilterSelect
        label="Priority"
        all="All priorities"
        options={PRIORITIES}
        value={list.filters.priority}
        onChange={(value) => list.setFilter("priority", value)}
      />
      <FilterSelect
        label="Visibility"
        all="All visibilities"
        options={VISIBILITIES}
        value={list.filters.visibility}
        onChange={(value) => list.setFilter("visibility", value)}
      />
    </>
  )
  const empty = {
    icon: FolderOpen,
    title: "No projects yet",
    description: canManage
      ? "Create your first security testing project to get started."
      : "An administrator adds you to the projects you work on.",
  }
  const shared = { list, filters, searchLabel: "Search by name" }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Projects"
        description={
          canManage
            ? "Create and manage security testing projects and their members."
            : "Projects you can access."
        }
      >
        <ToggleGroup
          type="single"
          value={view}
          onValueChange={(value) => value && setView(value)}
          variant="outline"
          size="sm"
          spacing={0}
          aria-label="View"
        >
          <ToggleGroupItem value="table" aria-label="Table">
            <Table2 className="size-4" />
          </ToggleGroupItem>
          <ToggleGroupItem value="cards" aria-label="Cards">
            <LayoutGrid className="size-4" />
          </ToggleGroupItem>
        </ToggleGroup>
        {canManage ? (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="size-4" /> New project
          </Button>
        ) : null}
      </PageHeader>

      {view === "table" ? (
        <DataTable
          {...shared}
          label="Projects"
          columns={columns}
          getRowId={({ id }) => id}
          query={query}
          sortable={SORTABLE}
          empty={empty}
          onRowClick={openDetails}
          canOpenRow={canOpen}
          bulkActions={
            canManage && !deleted
              ? (projects) => {
                  const open = projects.filter(
                    (project) => project.status !== "ARCHIVED",
                  )
                  return (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9"
                        disabled={open.length === 0}
                        onClick={() => archiveProjects(open)}
                      >
                        <Archive className="size-4" /> Archive
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        className="h-9"
                        onClick={() => deleteProjects(projects)}
                      >
                        <Trash2 className="size-4" /> Delete
                      </Button>
                    </>
                  )
                }
              : undefined
          }
        />
      ) : (
        <div className="flex flex-col gap-4">
          <ListToolbar {...shared} />
          {query.error && !query.data ? (
            <LoadError
              error={query.error}
              onRetry={() => void query.refetch()}
            />
          ) : query.data?.data.length === 0 ? (
            list.isFiltered ? (
              <NoMatch onClear={list.reset} />
            ) : (
              <EmptyState {...empty} />
            )
          ) : (
            <ProjectCards
              projects={query.data?.data}
              isStale={query.isPlaceholderData}
              actions={actions}
              canOpen={canOpen}
            />
          )}
          <TablePagination
            list={list}
            total={query.data?.meta.pagination?.total ?? 0}
          />
        </div>
      )}

      {details.target ? (
        <ProjectSheet
          key={details.target.id}
          project={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
          onCloseAutoFocus={(event) => returnFocusTo(detailsTrigger.current)(event)}
          actions={actionsFor}
        />
      ) : null}
      {creating ? (
        <CreateProjectDialog onClose={() => setCreating(false)} />
      ) : null}
      {dialogs}
    </div>
  )
}
