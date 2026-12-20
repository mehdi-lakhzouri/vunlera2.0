"use client"

import * as React from "react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { useListState } from "@/components/data-table/use-list-state"

type TableProps<Row> = React.ComponentProps<typeof DataTable<Row, string>>

/** A `DataTable` for rows already in the browser: it searches, sorts and cuts them itself. */
export function LocalDataTable<Row>({
  data,
  loading = false,
  searchKey,
  columns,
  ...props
}: Omit<TableProps<Row>, "query" | "list" | "sortable"> & {
  data: Row[]
  loading?: boolean
  /** The field that the search box looks into. */
  searchKey?: keyof Row & string
}) {
  const list = useListState({ filters: {} })
  const { page, limit, search = "" } = list.params

  const rows = React.useMemo(() => {
    const wanted = search.toLowerCase()
    const found =
      searchKey && wanted
        ? data.filter((row) => text(row, searchKey).toLowerCase().includes(wanted))
        : data
    const { by, order } = list.sort ?? {}
    if (!by) return found
    const direction = order === "desc" ? -1 : 1
    return [...found].sort(
      (a, b) =>
        direction *
        text(a, by).localeCompare(text(b, by), undefined, { numeric: true })
    )
  }, [data, search, searchKey, list.sort])

  const totalPages = Math.max(1, Math.ceil(rows.length / limit))
  // The rows may have been filtered outside of the table.
  const current = Math.min(page, totalPages)

  return (
    <DataTable
      {...props}
      columns={columns}
      sortable={columns.flatMap(sortableField)}
      list={{ ...list, page: current }}
      query={{
        data: {
          data: rows.slice((current - 1) * limit, current * limit),
          meta: {
            requestId: "",
            timestamp: "",
            pagination: { page: current, limit, total: rows.length, totalPages },
          },
        },
        error: null,
        isPending: loading,
        isPlaceholderData: false,
        refetch: () => undefined,
      }}
    />
  )
}

const text = (row: unknown, field: string) =>
  String((row as Record<string, unknown>)[field] ?? "")

const sortableField = <Row,>(column: Column<Row>): string[] =>
  "accessorKey" in column && column.enableSorting !== false
    ? [String(column.accessorKey)]
    : []
