import type { ListState } from "@/components/data-table/use-list-state"
import { ListToolbar } from "@/components/data-table/list-toolbar"
import { TablePagination } from "@/components/data-table/table-pagination"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { Skeleton } from "@/components/ui/skeleton"
import type { ResponseMeta } from "@/lib/api/models"
import { cn } from "@/lib/utils"

const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"

/** The same list as DataTable, one card per row. */
export function DataCards<Row>({
  label,
  query,
  list,
  searchLabel,
  filters,
  empty,
  getRowId,
  children,
}: {
  label: string
  query: {
    data?: { data: Row[]; meta: ResponseMeta }
    error: unknown
    isPlaceholderData: boolean
    refetch: () => unknown
  }
  list: ListState
  searchLabel?: string
  filters?: React.ReactNode
  /** Shown when nothing exists yet, without any filter. */
  empty: React.ComponentProps<typeof EmptyState>
  getRowId: (row: Row) => string
  children: (row: Row) => React.ReactNode
}) {
  const rows = query.data?.data

  let content: React.ReactNode
  if (query.error && !rows) {
    content = <LoadError error={query.error} onRetry={() => void query.refetch()} />
  } else if (!rows) {
    content = (
      <div className={GRID} aria-busy="true">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-56 rounded-3xl" />
        ))}
      </div>
    )
  } else if (rows.length === 0) {
    content = list.isFiltered ? (
      <NoMatch onClear={list.reset} />
    ) : (
      <EmptyState {...empty} />
    )
  } else {
    content = (
      <ul
        aria-label={label}
        className={cn(GRID, "stagger-pop", query.isPlaceholderData && "opacity-60")}
      >
        {rows.map((row) => (
          <li key={getRowId(row)}>{children(row)}</li>
        ))}
      </ul>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar list={list} searchLabel={searchLabel} filters={filters} />
      {content}
      <TablePagination
        list={list}
        total={query.data?.meta.pagination?.total ?? 0}
      />
    </div>
  )
}
