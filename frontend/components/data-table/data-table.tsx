"use client"

import * as React from "react"
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type RowSelectionState,
  type VisibilityState,
} from "@tanstack/react-table"
import { ArrowDown, ArrowUp, ArrowUpDown, SlidersHorizontal } from "lucide-react"

import { ListToolbar } from "@/components/data-table/list-toolbar"
import { TablePagination } from "@/components/data-table/table-pagination"
import type { ListState, Sort } from "@/components/data-table/use-list-state"
import { EmptyState, NoMatch } from "@/components/shared/empty-state"
import { LoadError } from "@/components/shared/load-error"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import type { ResponseMeta } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/** A column sorts when its id is one of the fields the API sorts on. */
export type Column<Row> = ColumnDef<Row, unknown>

interface DataTableProps<Row, Field extends string> {
  /** Says what the table lists. */
  label: string
  columns: Column<Row>[]
  getRowId: (row: Row) => string
  query: {
    data?: { data: Row[]; meta: ResponseMeta }
    error: unknown
    isPending: boolean
    isPlaceholderData: boolean
    refetch: () => unknown
  }
  list: ListState & {
    sort?: Sort<Field>
    setSort: (sort: Sort<Field>) => void
  }
  /** Fields the API sorts on. */
  sortable?: readonly Field[]
  searchLabel?: string
  filters?: React.ReactNode
  /** Shown when nothing exists yet, without any filter. */
  empty: React.ComponentProps<typeof EmptyState>
  /** A shortcut for the mouse: a cell must also offer a button or a link. */
  onRowClick?: (row: Row) => void
  canSelect?: (row: Row) => boolean
  bulkActions?: (rows: Row[]) => React.ReactNode
}

const INTERACTIVE = "a, button, input, label, [role='checkbox']"

/** A page of a list that the API searches, sorts and paginates. */
export function DataTable<Row, Field extends string = never>({
  label,
  columns,
  getRowId,
  query,
  list,
  sortable = [],
  searchLabel,
  filters,
  empty,
  onRowClick,
  canSelect,
  bulkActions,
}: DataTableProps<Row, Field>) {
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({})
  const [columnVisibility, setColumnVisibility] =
    React.useState<VisibilityState>({})

  const rows = query.data?.data
  // eslint-disable-next-line react-hooks/incompatible-library -- the table is not memoized
  const table = useReactTable({
    data: rows ?? NO_ROWS,
    columns: bulkActions ? [selectColumn as Column<Row>, ...columns] : columns,
    getRowId,
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    manualSorting: true,
    enableRowSelection: canSelect ? ({ original }) => canSelect(original) : true,
    state: { rowSelection, columnVisibility },
    onRowSelectionChange: setRowSelection,
    onColumnVisibilityChange: setColumnVisibility,
  })

  // Rows of other pages may be remembered, but actions only apply to visible ones.
  const selected = table.getSelectedRowModel().rows.map(({ original }) => original)
  const columnCount = table.getVisibleLeafColumns().length
  const hideable = table
    .getAllLeafColumns()
    .filter(({ columnDef }) => typeof columnDef.header === "string")

  function sortProps(id: string) {
    const field = sortable.find((name) => name === id)
    if (!field) return undefined
    const order = list.sort?.by === field ? list.sort.order : undefined
    return {
      order,
      toggle: () =>
        list.setSort({ by: field, order: order === "asc" ? "desc" : "asc" }),
    }
  }

  return (
    <div className="space-y-3">
      <ListToolbar list={list} searchLabel={searchLabel} filters={filters}>
        {selected.length > 0 ? bulkActions?.(selected) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-9">
              <SlidersHorizontal className="size-4" /> Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {hideable.map((column) => (
              <DropdownMenuCheckboxItem
                key={column.id}
                checked={column.getIsVisible()}
                onCheckedChange={(visible) => column.toggleVisibility(visible)}
                onSelect={(event) => event.preventDefault()}
              >
                {column.columnDef.header as string}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </ListToolbar>

      {query.error && !rows ? (
        <LoadError error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className="overflow-x-auto rounded-2xl border">
          <Table
            aria-label={label}
            aria-busy={query.isPending || query.isPlaceholderData}
            className={cn(
              "transition-opacity",
              query.isPlaceholderData && "opacity-60",
            )}
          >
            <TableHeader className="bg-muted/30">
              {table.getHeaderGroups().map((group) => (
                <TableRow key={group.id} className="hover:bg-transparent">
                  {group.headers.map((header) => {
                    const sort = sortProps(header.column.id)
                    const content = flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )
                    return (
                      <TableHead
                        key={header.id}
                        aria-sort={
                          sort?.order &&
                          (sort.order === "asc" ? "ascending" : "descending")
                        }
                        className="h-10 text-xs font-semibold tracking-wider text-muted-foreground uppercase"
                      >
                        {sort ? (
                          <button
                            type="button"
                            onClick={sort.toggle}
                            className="-mx-1 inline-flex items-center gap-1 rounded-md px-1 tracking-wider uppercase outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
                          >
                            {content}
                            <SortIcon order={sort.order} />
                          </button>
                        ) : (
                          content
                        )}
                      </TableHead>
                    )
                  })}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {query.isPending ? (
                Array.from({ length: 5 }, (_, row) => (
                  <TableRow key={row}>
                    {Array.from({ length: columnCount }, (_, cell) => (
                      <TableCell key={cell} className="h-14">
                        <Skeleton className="h-4 w-full" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              ) : table.getRowModel().rows.length === 0 ? (
                <TableRow className="hover:bg-transparent">
                  <TableCell colSpan={columnCount} className="whitespace-normal">
                    {list.isFiltered ? (
                      <NoMatch onClear={list.reset} />
                    ) : (
                      <EmptyState {...empty} />
                    )}
                  </TableCell>
                </TableRow>
              ) : (
                table.getRowModel().rows.map((row) => (
                  <TableRow
                    key={row.id}
                    data-state={row.getIsSelected() ? "selected" : undefined}
                    className={onRowClick && "cursor-pointer"}
                    onClick={(event) => {
                      const element = event.target as HTMLElement
                      // Menus and dialogs opened by the row are elsewhere in the page.
                      if (!event.currentTarget.contains(element)) return
                      if (element.closest(INTERACTIVE)) return
                      onRowClick?.(row.original)
                    }}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="py-2.5">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <TablePagination
        list={list}
        total={query.data?.meta.pagination?.total ?? 0}
        selected={selected.length}
      />
    </div>
  )
}

const NO_ROWS: never[] = []

const selectColumn: Column<unknown> = {
  id: "select",
  header: ({ table }) => (
    <Checkbox
      aria-label="Select all rows of this page"
      checked={
        table.getIsAllPageRowsSelected() ||
        (table.getIsSomePageRowsSelected() && "indeterminate")
      }
      onCheckedChange={(checked) =>
        table.toggleAllPageRowsSelected(checked === true)
      }
    />
  ),
  cell: ({ row }) => (
    <Checkbox
      aria-label="Select row"
      checked={row.getIsSelected()}
      disabled={!row.getCanSelect()}
      onCheckedChange={(checked) => row.toggleSelected(checked === true)}
    />
  ),
}

function SortIcon({ order }: { order?: "asc" | "desc" }) {
  const Icon = order === "asc" ? ArrowUp : order ? ArrowDown : ArrowUpDown
  return <Icon aria-hidden className={cn("size-3", !order && "opacity-40")} />
}
