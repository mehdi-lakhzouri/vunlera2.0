"use client"

import { useRouter } from "next/navigation"
import { ArrowUpRight, Bug, Copy, FileSearch } from "lucide-react"
import { toast } from "sonner"

import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import type { View } from "@/components/data-table/view-toggle"
import { seenIn, TrackingBadge, WhereCell } from "@/components/findings/finding-cells"
import { evidenceHref, findingHref } from "@/components/findings/finding-meta"
import { FindingCard } from "@/components/findings/list/finding-card"
import { FindingFilters, type FindingList } from "@/components/findings/list/finding-filters"
import { SORTABLE } from "@/components/findings/list/use-finding-list"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { ConfidenceBadge, ZapRiskBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { targetHref } from "@/components/targets/use-target-actions"
import type { useFindings } from "@/lib/api/findings"
import type { FindingItem } from "@/lib/api/models"

/** As a table or as cards. The API searches, filters, sorts and paginates. */
export function FindingsList({
  list,
  query,
  view,
}: {
  list: FindingList
  query: ReturnType<typeof useFindings>
  view: View
}) {
  const router = useRouter()
  const actions = (finding: FindingItem): Action[] => [
    {
      label: "Open",
      icon: ArrowUpRight,
      shortcut: "O",
      onSelect: () => router.push(findingHref(finding)),
    },
    {
      label: "See the evidence",
      icon: FileSearch,
      shortcut: "E",
      onSelect: () => router.push(evidenceHref(finding)),
    },
    {
      label: "Copy the link",
      icon: Copy,
      shortcut: "C",
      onSelect: () =>
        void navigator.clipboard
          .writeText(new URL(findingHref(finding), window.location.origin).href)
          .then(() => toast.success("Link copied.")),
    },
  ]
  const shared = {
    label: "Findings",
    query,
    list,
    getRowId: ({ id }: FindingItem) => id,
    searchLabel: "Search the findings",
    filters: <FindingFilters list={list} />,
    empty: {
      icon: Bug,
      title: "No finding yet",
      description:
        "They appear once a scan that reports alerts has ended, or a report of ZAP was imported.",
    },
  }
  return view === "cards" ? (
    <DataCards {...shared}>
      {(finding) => <FindingCard finding={finding} actions={actions(finding)} />}
    </DataCards>
  ) : (
    <DataTable
      {...shared}
      columns={[...COLUMNS, menuColumn(actions)]}
      sortable={SORTABLE}
      onRowClick={(finding) => router.push(findingHref(finding))}
    />
  )
}

const COLUMNS: Column<FindingItem>[] = [
  {
    id: "title",
    header: "Finding",
    enableHiding: false,
    cell: ({ row: { original } }) => (
      <div className="max-w-60">
        <RowTitle
          title={original.title}
          subtitle={[
            `Rule ${original.alertRef}`,
            original.cweId && `CWE-${original.cweId}`,
          ]
            .filter(Boolean)
            .join(" · ")}
          href={findingHref(original)}
        />
      </div>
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
    id: "where",
    header: "Where",
    cell: ({ row }) => <WhereCell finding={row.original} />,
  },
  {
    id: "target",
    header: "Target",
    cell: ({ row: { original } }) => (
      <div className="max-w-32">
        <RowTitle
          title={original.targetName}
          subtitle={original.projectName}
          href={targetHref({ projectId: original.projectId, id: original.targetId })}
        />
      </div>
    ),
  },
  {
    id: "seen",
    header: "Seen",
    cell: ({ row: { original } }) => (
      <div className="flex flex-col items-start gap-1">
        <TrackingBadge value={original.tracking} />
        <span className="text-xs text-muted-foreground tabular-nums">
          {seenIn(original)}
        </span>
      </div>
    ),
  },
  {
    id: "lastSeenAt",
    header: "Last seen",
    cell: ({ row }) => <DateCell value={row.original.lastSeenAt} />,
  },
]

const menuColumn = (
  actions: (finding: FindingItem) => Action[],
): Column<FindingItem> => ({
  id: "actions",
  header: () => <span className="sr-only">Actions</span>,
  cell: ({ row: { original } }) => (
    <div className="text-right">
      <ActionsMenu label={`Actions for ${original.title}`} actions={actions(original)} />
    </div>
  ),
})
