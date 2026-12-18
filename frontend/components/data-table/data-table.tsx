"use client"

import * as React from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { ChevronDown, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Search, SlidersHorizontal, ChevronUp } from "lucide-react"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { EmptyState } from "@/components/shared/empty-state"
import { cn } from "@/lib/utils"

export interface RowModel<TData> {
  original: TData
  getIsSelected: () => boolean
  toggleSelected: (v: boolean) => void
}

export interface TableMeta {
  getIsAllPageRowsSelected: () => boolean
  toggleAllPageRowsSelected: (v: boolean) => void
}

export interface ColumnDef<TData> {
  id?: string
  accessorKey?: keyof TData & string
  header?: string | ((ctx: { table: TableMeta }) => React.ReactNode)
  cell: (ctx: { row: RowModel<TData>; getValue: () => unknown }) => React.ReactNode
  enableSorting?: boolean
  enableHiding?: boolean
}

interface DataTableProps<TData> {
  columns: ColumnDef<TData>[]
  data: TData[]
  className?: string
  tableContainerClassName?: string
  searchKey?: string
  searchPlaceholder?: string
  loading?: boolean
  emptyType?: "projects" | "targets" | "scans" | "findings" | "reports" | "approvals" | "knowledge" | "auditLogs" | "discoveredUrls" | "policies" | "guardrails"
  onRowClick?: (row: TData) => void
  toolbar?: React.ReactNode
  bulkActions?: (selectedRows: TData[]) => React.ReactNode
  getRowId?: (row: TData, index: number) => string
}

export function DataTable<TData>({ columns, data, className, tableContainerClassName, searchKey, searchPlaceholder = "Search...", loading = false, emptyType, onRowClick, toolbar, bulkActions, getRowId }: DataTableProps<TData>) {
  const [search, setSearch] = React.useState("")
  const [sortKey, setSortKey] = React.useState<string | null>(null)
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("asc")
  const [page, setPage] = React.useState(0)
  const [pageSize, setPageSize] = React.useState(10)
  const [selected, setSelected] = React.useState<Set<string>>(new Set())
  const [hiddenCols, setHiddenCols] = React.useState<Set<string>>(new Set())

  const filtered = React.useMemo(() => {
    if (!search || !searchKey) return data
    return data.filter((row) => {
      const val = (row as Record<string, unknown>)[searchKey]
      return String(val ?? "")
        .toLowerCase()
        .includes(search.toLowerCase())
    })
  }, [data, search, searchKey])

  const sorted = React.useMemo(() => {
    if (!sortKey) return filtered
    return [...filtered].sort((a, b) => {
      const av = String((a as Record<string, unknown>)[sortKey] ?? "")
      const bv = String((b as Record<string, unknown>)[sortKey] ?? "")
      return sortDir === "asc" ? av.localeCompare(bv) : bv.localeCompare(av)
    })
  }, [filtered, sortKey, sortDir])

  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize))
  const safePage = Math.min(page, pageCount - 1)
  const paged = sorted.slice(safePage * pageSize, (safePage + 1) * pageSize)

  const rowId = React.useCallback((row: TData, index: number) => getRowId?.(row, index) ?? String(index), [getRowId])

  const allSelected = paged.length > 0 && paged.every((row, i) => selected.has(rowId(row, safePage * pageSize + i)))
  const selectedRows = sorted.filter((row, i) => selected.has(rowId(row, i))) as TData[]

  const toggleAll = (v: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      paged.forEach((row, i) => {
        const idx = safePage * pageSize + i
        const id = rowId(row, idx)
        if (v) next.add(id)
        else next.delete(id)
      })
      return next
    })
  }

  const toggleRow = (id: string, v: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (v) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const handleSort = (key: string) => {
    if (sortKey === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"))
    else {
      setSortKey(key)
      setSortDir("asc")
    }
  }

  const tableMeta: TableMeta = {
    getIsAllPageRowsSelected: () => allSelected,
    toggleAllPageRowsSelected: toggleAll,
  }

  const visibleColumns = columns.filter((col) => {
    const key = col.id ?? col.accessorKey ?? ""
    return !hiddenCols.has(key)
  })

  const hideableColumns = columns.filter((col) => col.enableHiding !== false && (col.id ?? col.accessorKey))

  return (
    <div className={cn("space-y-3", className)}>
      <div className="flex items-center gap-2 flex-wrap">
        {searchKey !== undefined && (
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              placeholder={searchPlaceholder}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(0)
              }}
              className="pl-8 h-9"
            />
          </div>
        )}
        {toolbar}
        <div className="ml-auto flex items-center gap-2">
          {bulkActions && selectedRows.length > 0 && bulkActions(selectedRows)}
          {hideableColumns.length > 0 && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="h-9">
                  <SlidersHorizontal className="size-4 mr-1" />
                  Columns
                  <ChevronDown className="size-4 ml-1 opacity-50" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {hideableColumns.map((col) => {
                  const key = col.id ?? col.accessorKey ?? ""
                  return (
                    <DropdownMenuCheckboxItem
                      key={key}
                      className="capitalize"
                      checked={!hiddenCols.has(key)}
                      onCheckedChange={(v) => {
                        setHiddenCols((prev) => {
                          const next = new Set(prev)
                          if (v) next.delete(key)
                          else next.add(key)
                          return next
                        })
                      }}
                    >
                      {key.replace(/_/g, " ")}
                    </DropdownMenuCheckboxItem>
                  )
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <div className={cn("overflow-x-auto rounded-md border", tableContainerClassName)}>
        <Table>
          <TableHeader className="bg-muted/30">
            <TableRow className="hover:bg-transparent border-b">
              {visibleColumns.map((col, ci) => {
                const key = col.id ?? col.accessorKey ?? String(ci)
                const isSortable = col.enableSorting !== false && col.accessorKey
                return (
                  <TableHead
                    key={key + ci}
                    className={cn("text-xs font-semibold text-muted-foreground uppercase tracking-wider h-10", isSortable && "cursor-pointer select-none")}
                    onClick={() => isSortable && handleSort(col.accessorKey as string)}
                  >
                    <div className="flex items-center gap-1">
                      {typeof col.header === "function" ? col.header({ table: tableMeta }) : (col.header ?? "")}
                      {isSortable && sortKey === col.accessorKey && (sortDir === "asc" ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />)}
                    </div>
                  </TableHead>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <TableRow key={i}>
                  {visibleColumns.map((_, j) => (
                    <TableCell key={j}>
                      <Skeleton className="h-4 w-full" />
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : paged.length ? (
              paged.map((row, ri) => {
                const globalIdx = safePage * pageSize + ri
                const id = rowId(row, globalIdx)
                const isSelected = selected.has(id)
                return (
                  <TableRow
                    key={ri}
                    data-state={isSelected ? "selected" : undefined}
                    className={onRowClick ? "cursor-pointer" : ""}
                    onClick={(event) => {
                      const el = event.target as HTMLElement
                      // Ignore clicks marked no-row-click, and clicks that come
                      // from portaled Radix content (dropdown/select/dialog),
                      // which bubble through the React tree to this row.
                      if (el.closest("[data-no-row-click]")) return
                      if (el.closest("[data-radix-popper-content-wrapper]")) return
                      if (el.closest("[role='menu'],[role='dialog'],[role='listbox']")) return
                      onRowClick?.(row)
                    }}
                  >
                    {visibleColumns.map((col, ci) => {
                      const key = col.id ?? col.accessorKey ?? String(ci)
                      const value = col.accessorKey ? (row as Record<string, unknown>)[col.accessorKey] : undefined
                      return (
                        <TableCell
                          key={key + ci}
                          className="py-2.5"
                          onClick={(e) => {
                            if ((e.target as HTMLElement).closest("[data-no-row-click]")) e.stopPropagation()
                          }}
                        >
                          {col.cell({
                            row: {
                              original: row,
                              getIsSelected: () => isSelected,
                              toggleSelected: (v) => toggleRow(id, v),
                            },
                            getValue: () => value,
                          })}
                        </TableCell>
                      )
                    })}
                  </TableRow>
                )
              })
            ) : (
              <TableRow>
                <TableCell colSpan={visibleColumns.length} className="h-48">
                  {emptyType ? <EmptyState type={emptyType} /> : <p className="text-center text-muted-foreground text-sm">No results found.</p>}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="text-sm text-muted-foreground">
          {selectedRows.length > 0 && <span>{selectedRows.length} of </span>}
          {sorted.length} row(s)
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <span>Rows:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(v) => {
                setPageSize(Number(v))
                setPage(0)
              }}
            >
              <SelectTrigger className="h-8 w-16">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 25, 50].map((s) => (
                  <SelectItem key={s} value={String(s)}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <span className="text-sm text-muted-foreground">
            Page {safePage + 1} of {pageCount}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon-sm" onClick={() => setPage(0)} disabled={safePage === 0}>
              <ChevronsLeft className="size-4" />
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={safePage === 0}>
              <ChevronLeft className="size-4" />
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))} disabled={safePage >= pageCount - 1}>
              <ChevronRight className="size-4" />
            </Button>
            <Button variant="outline" size="icon-sm" onClick={() => setPage(pageCount - 1)} disabled={safePage >= pageCount - 1}>
              <ChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
