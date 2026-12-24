"use client"

import * as React from "react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import {
  useListState,
  type ListState,
  type Sort,
} from "@/components/data-table/use-list-state"

type TableProps<Row> = React.ComponentProps<typeof DataTable<Row, string>>

type LocalList = ListState & {
  sort?: Sort
  /** The search once the typing stops. */
  params: { search?: string }
}

/** What the API does for the other lists: searches, sorts and cuts the rows. */
export function useLocalPage<Row, State extends LocalList>({
  data,
  loading = false,
  searchKey,
  list,
}: {
  data: Row[]
  loading?: boolean
  /** The field that the search box looks into. */
  searchKey?: keyof Row & string
  list: State
}) {
  const { page, limit } = list
  const { search = "" } = list.params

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

  return {
    list: { ...list, page: current },
    query: {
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
    },
  }
}

/** A `DataTable` for rows already in the browser. */
export function LocalDataTable<Row>({
  data,
  loading,
  searchKey,
  columns,
  ...props
}: Omit<TableProps<Row>, "query" | "list" | "sortable"> & {
  data: Row[]
  loading?: boolean
  searchKey?: keyof Row & string
}) {
  const list = useListState({ filters: {} })
  const page = useLocalPage({ data, loading, searchKey, list })
  return (
    <DataTable
      {...props}
      {...page}
      columns={columns}
      sortable={columns.flatMap(sortableField)}
    />
  )
}

const text = (row: unknown, field: string) =>
  String((row as Record<string, unknown>)[field] ?? "")

/** Only a column that names the field it shows. */
const sortableField = <Row,>(column: Column<Row>): string[] =>
  "accessorKey" in column && column.enableSorting !== false
    ? [String(column.accessorKey)]
    : []
