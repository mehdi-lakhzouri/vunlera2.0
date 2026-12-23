"use client"

import * as React from "react"
import { Puzzle } from "lucide-react"

import type { Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { LocalDataTable } from "@/components/data-table/local-data-table"
import { RowTitle } from "@/components/shared/cells"
import { Badge } from "@/components/ui/badge"
import type { ZapAddOn } from "@/lib/api/models"
import { humanize } from "@/lib/utils"

const COLUMNS: Column<ZapAddOn>[] = [
  {
    accessorKey: "name",
    header: "Add-on",
    enableHiding: false,
    cell: ({ row: { original } }) => (
      <RowTitle title={original.name} subtitle={original.id} mono />
    ),
  },
  {
    accessorKey: "version",
    header: "Version",
    cell: ({ row }) => (
      <span className="font-mono text-xs">{row.original.version}</span>
    ),
  },
  {
    accessorKey: "status",
    header: "Maturity",
    cell: ({ row: { original } }) => (
      <Badge variant={original.status === "release" ? "secondary" : "outline"}>
        {humanize(original.status)}
      </Badge>
    ),
  },
]

/** What is installed in ZAP, as it last said. */
export function AddOnsTable({ addOns }: { addOns: ZapAddOn[] }) {
  const [maturity, setMaturity] = React.useState<string>()
  const maturities = [...new Set(addOns.map(({ status }) => status))].sort()
  return (
    <LocalDataTable
      label="Add-ons"
      data={maturity ? addOns.filter(({ status }) => status === maturity) : addOns}
      columns={COLUMNS}
      getRowId={({ id }) => id}
      searchKey="name"
      searchLabel="Search by name"
      filters={
        <FilterSelect
          label="Maturity"
          all="All maturities"
          options={maturities}
          value={maturity}
          onChange={setMaturity}
        />
      }
      empty={{
        icon: Puzzle,
        title: "No add-ons known yet",
        description: "Check the connection to read them from ZAP.",
      }}
    />
  )
}
