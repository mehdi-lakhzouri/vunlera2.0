"use client"

import { FileSearch, ListTree } from "lucide-react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { useListState } from "@/components/data-table/use-list-state"
import { WhereCell } from "@/components/findings/finding-cells"
import { evidenceHref } from "@/components/findings/finding-meta"
import { scanHref, TYPES } from "@/components/scans/scan-meta"
import { ConfidenceBadge, ZapRiskBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { Button } from "@/components/ui/button"
import { useFindingOccurrences } from "@/lib/api/findings"
import type { Finding, FindingOccurrence } from "@/lib/api/models"
import { replaceAddress } from "@/lib/navigation"

/** Every alert of the finding, the latest scan first. */
export function OccurrencesTab({ finding }: { finding: Finding }) {
  const list = useListState({ filters: {} })
  const { page, limit } = list.params
  const query = useFindingOccurrences(finding.id, { page, limit })
  const { projectId, targetId } = finding

  const columns: Column<FindingOccurrence>[] = [
    {
      id: "scan",
      header: "Scan",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.scan.name}
          subtitle={[
            original.scan.imported ? "Imported report" : TYPES[original.scan.type].label,
            original.scan.partial && "partial",
          ]
            .filter(Boolean)
            .join(" · ")}
          href={scanHref({ projectId, targetId, id: original.scan.id })}
        />
      ),
    },
    {
      id: "where",
      header: "Where",
      cell: ({ row: { original } }) => (
        <WhereCell finding={{ ...original, siteWide: false }} />
      ),
    },
    {
      id: "severity",
      header: "ZAP severity",
      cell: ({ row }) => <ZapRiskBadge value={row.original.severity} />,
    },
    {
      id: "confidence",
      header: "ZAP confidence",
      cell: ({ row }) => <ConfidenceBadge value={row.original.confidence} />,
    },
    {
      id: "seenAt",
      header: "Seen",
      cell: ({ row }) => <DateCell value={row.original.seenAt} />,
    },
    {
      id: "evidence",
      header: () => <span className="sr-only">Evidence</span>,
      cell: ({ row: { original } }) => (
        <div className="text-right">
          <Button
            variant="outline"
            size="sm"
            aria-label={`See the evidence of ${original.method} ${original.url}`}
            onClick={() => replaceAddress(evidenceHref(finding, original.alertId))}
          >
            <FileSearch data-icon="inline-start" /> Evidence
          </Button>
        </div>
      ),
    },
  ]

  return (
    <DataTable
      label="Occurrences"
      columns={columns}
      getRowId={({ alertId }) => alertId}
      query={query}
      list={list}
      empty={{
        icon: ListTree,
        title: "No occurrence",
        description: "The scans that saw it were removed.",
      }}
    />
  )
}
