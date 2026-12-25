"use client"

import { Copy, FileSearch } from "lucide-react"
import { toast } from "sonner"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { NoResults } from "@/components/scans/detail/no-results"
import { SiteTree } from "@/components/scans/detail/site-tree"
import { SOURCES } from "@/components/scans/scan-meta"
import { Panel } from "@/components/shared/panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { Scan, ScanResource, ScanResourceSource } from "@/lib/api/models"
import { useScanResources } from "@/lib/api/scans"

type Filters = { source: ScanResourceSource | undefined }

/** What the spiders found, as a tree and as a list. */
export function ResourcesTab({ scan }: { scan: Scan }) {
  // Null as well when the results could not be read.
  if (scan.summary?.resources === null || !scan.summary) {
    return <NoResults scan={scan} what="resources" />
  }
  return <Resources scan={scan} />
}

function Resources({ scan }: { scan: Scan }) {
  const list = useListState<Filters>({ limit: 25, filters: { source: undefined } })
  const query = useScanResources(scan, list.params)

  return (
    <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[19rem_minmax(0,1fr)]">
      <Panel
        title="Site tree"
        description="Press a node to list only what is under it."
      >
        <SiteTree scan={scan} selected={list.search} onSelect={list.setSearch} />
      </Panel>
      <DataTable
        label="Resources"
        columns={COLUMNS}
        getRowId={({ id }) => id}
        query={query}
        list={list}
        searchLabel="Search in the addresses"
        filters={
          <FilterSelect
            label="Found by"
            all="Found by any spider"
            options={Object.keys(SOURCES) as ScanResourceSource[]}
            value={list.filters.source}
            onChange={(value) => list.setFilter("source", value)}
            format={(value) => SOURCES[value].label}
          />
        }
        empty={{
          icon: FileSearch,
          title: "No resource kept",
          description:
            "ZAP found nothing inside the scope. Check the address of the target, and what its scope includes.",
        }}
      />
    </div>
  )
}

const COLUMNS: Column<ScanResource>[] = [
  {
    id: "url",
    header: "Address",
    enableHiding: false,
    cell: ({ row: { original } }) => (
      <div className="flex max-w-xl items-center gap-1">
        <span className="min-w-0 truncate font-mono text-xs" title={original.url}>
          {original.url}
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label={`Copy ${original.url}`}
          onClick={() =>
            void navigator.clipboard
              .writeText(original.url)
              .then(() => toast.success("Address copied."))
          }
        >
          <Copy />
        </Button>
      </div>
    ),
  },
  {
    id: "method",
    header: "Method",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">
        {row.original.method ?? "—"}
      </span>
    ),
  },
  {
    id: "statusCode",
    header: "Answer",
    cell: ({ row: { original } }) =>
      original.statusCode === null ? (
        <span className="text-xs text-muted-foreground">—</span>
      ) : (
        <Badge
          variant={original.statusCode >= 400 ? "outline" : "secondary"}
          className="tabular-nums"
        >
          {original.statusCode}
        </Badge>
      ),
  },
  {
    id: "source",
    header: "Found by",
    cell: ({ row }) => {
      const { label, icon: Icon } = SOURCES[row.original.source]
      return (
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon className="size-3.5" aria-hidden="true" /> {label}
        </span>
      )
    },
  },
]
