"use client"

import * as React from "react"
import {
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
  canOpenRow?: (row: Row) => boolean
  canSelect?: (row: Row) => boolean
  /** `clear` forgets the selection, once something was done with it. */
  bulkActions?: (rows: Row[], clear: () => void) => React.ReactNode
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
  canOpenRow,
  canSelect,
  bulkActions,
}: DataTableProps<Row, Field>) {
  const [rowSelection, setRowSelection] = React.useState<RowSelectionState>({})
  const [columnVisibility, setColumnVisibility] =
    React.useState<VisibilityState>({})

  const rows = query.data?.data
  const lastMenu = React.useRef<{ element: HTMLElement; index: number }>(undefined)
  const body = React.useRef<HTMLTableSectionElement>(null)

  // The focus of a deleted row goes to the one that takes its place.
  React.useEffect(() => {
    const last = lastMenu.current
    if (!last || last.element.isConnected) return
    lastMenu.current = undefined
    if (document.activeElement !== document.body) return
    const menus = rowMenus(body.current)
    menus[Math.min(last.index, menus.length - 1)]?.focus()
  }, [rows])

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
        {selected.length > 0 ? bulkActions?.(selected, () => setRowSelection({})) : null}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="h-9">
              <SlidersHorizontal className="size-4" /> Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" loop>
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
                    const content = renderPart(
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
            <TableBody
              ref={body}
              onKeyDownCapture={moveBetweenMenus}
              onFocusCapture={({ target, currentTarget }) => {
                const index = rowMenus(currentTarget).indexOf(target)
                if (index >= 0) lastMenu.current = { element: target, index }
              }}
            >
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
                    className={
                      onRowClick && (canOpenRow?.(row.original) ?? true)
                        ? "cursor-pointer"
                        : undefined
                    }
                    onClick={(event) => {
                      const element = event.target as HTMLElement
                      // Menus and dialogs opened by the row are elsewhere in the page.
                      if (!event.currentTarget.contains(element)) return
                      if (element.closest(INTERACTIVE)) return
                      if (canOpenRow && !canOpenRow(row.original)) return
                      onRowClick?.(row.original)
                    }}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <TableCell key={cell.id} className="py-2.5">
                        {renderPart(cell.column.columnDef.cell, cell.getContext())}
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

/**
 * Calls what a column gives, where `flexRender` would make a component of it.
 * Columns are written in the page: each render would be another component, and
 * React would replace the cell, with its open menu and its focus.
 */
const renderPart = <Context,>(
  part: React.ReactNode | ((context: Context) => React.ReactNode),
  context: Context,
) => (typeof part === "function" ? part(context) : part)

const ROW_MENU = "[aria-haspopup=menu]"

const rowMenus = (body: HTMLElement | null) => [
  ...(body?.querySelectorAll<HTMLElement>(ROW_MENU) ?? []),
]

/** The arrows go from the menu of a row to the next one. Enter opens it. */
function moveBetweenMenus(event: React.KeyboardEvent<HTMLElement>) {
  // Not the items of an open menu: they are elsewhere in the page.
  if (!(event.target as HTMLElement).matches(ROW_MENU)) return
  const menus = rowMenus(event.currentTarget)
  const index = menus.indexOf(event.target as HTMLElement)
  const next = {
    ArrowUp: index - 1,
    ArrowDown: index + 1,
    Home: 0,
    End: menus.length - 1,
  }[event.key]
  if (next === undefined) return
  event.preventDefault()
  event.stopPropagation()
  menus[next]?.focus()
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
