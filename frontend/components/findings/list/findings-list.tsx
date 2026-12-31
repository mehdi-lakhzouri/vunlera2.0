"use client"

import { useRouter } from "next/navigation"
import { ArrowUpRight, Bug, Copy, FileSearch, PenLine, Sparkles } from "lucide-react"
import { toast } from "sonner"

import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import type { View } from "@/components/data-table/view-toggle"
import { useAnalyse } from "@/components/findings/batch/use-analyse"
import { AiVerdict, seenIn, TrackingBadge, WhereCell } from "@/components/findings/finding-cells"
import { analysisHref, evidenceHref, findingHref } from "@/components/findings/finding-meta"
import { FindingCard } from "@/components/findings/list/finding-card"
import { FindingFilters, type FindingList } from "@/components/findings/list/finding-filters"
import { SORTABLE } from "@/components/findings/list/use-finding-list"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { ConfidenceBadge, ReviewStateBadge, ZapRiskBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { targetHref } from "@/components/targets/use-target-actions"
import { Button } from "@/components/ui/button"
import { useStartAnalysis } from "@/lib/api/analyses"
import type { useFindings } from "@/lib/api/findings"
import type { FindingItem } from "@/lib/api/models"
import { useSession } from "@/lib/auth/session"

/** As a table or as cards. The API searches, filters, sorts and paginates. */
export function FindingsList({
  list,
  query,
  view,
  onAnalysed,
}: {
  list: FindingList
  query: ReturnType<typeof useFindings>
  view: View
  /** The analyses of a selection started. */
  onAnalysed: (ids: string[]) => void
}) {
  const router = useRouter()
  const canAnalyse = useSession().can("finding:analyse")
  const { mutate: analyseOne } = useStartAnalysis()
  const [dialog, analyse] = useAnalyse({ onStarted: onAnalysed })

  /** The next step with the agent. The API checks the project. */
  const analysisAction = (finding: FindingItem): Action => {
    const open = () => router.push(analysisHref(finding))
    switch (finding.analysisState) {
      case "NOT_SUPPORTED":
        return { label: "Decide myself", icon: PenLine, shortcut: "A", onSelect: open }
      case "IN_PROGRESS":
        return { label: "Follow the analysis", icon: Sparkles, shortcut: "A", onSelect: open }
      case "WAITING_FOR_REVIEW":
        return { label: "Review the proposal", icon: Sparkles, shortcut: "A", onSelect: open }
      default:
        return {
          label: finding.analysisId ? "Analyse again" : "Analyse",
          icon: Sparkles,
          shortcut: "A",
          onSelect: () => analyseOne(finding.id),
        }
    }
  }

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
    ...(canAnalyse ? [analysisAction(finding)] : []),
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
  if (view === "cards") {
    return (
      <DataCards {...shared}>
        {(finding) => <FindingCard finding={finding} actions={actions(finding)} />}
      </DataCards>
    )
  }
  return (
    <>
      <DataTable
        {...shared}
        columns={[...COLUMNS, menuColumn(actions)]}
        sortable={SORTABLE}
        onRowClick={(finding) => router.push(findingHref(finding))}
        bulkActions={
          canAnalyse
            ? (findings, clear) => (
                <Button size="sm" className="h-9" onClick={() => analyse(findings, clear)}>
                  <Sparkles data-icon="inline-start" /> Analyse {findings.length} selected
                </Button>
              )
            : undefined
        }
      />
      {dialog}
    </>
  )
}

const COLUMNS: Column<FindingItem>[] = [
  {
    id: "title",
    header: "Finding",
    enableHiding: false,
    cell: ({ row: { original } }) => (
      <div className="max-w-52">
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
    id: "aiVerdict",
    header: "AI verdict",
    cell: ({ row }) => <AiVerdict finding={row.original} />,
  },
  {
    id: "decision",
    header: "Human decision",
    cell: ({ row }) => <ReviewStateBadge value={row.original.reviewState} />,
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
      <div className="max-w-28">
        <RowTitle
          title={original.targetName}
          subtitle={original.projectName}
          href={targetHref({ projectId: original.projectId, id: original.targetId })}
        />
      </div>
    ),
  },
  {
    // One column for both: the menu of the row has to stay on the screen.
    id: "lastSeenAt",
    header: "Last seen",
    cell: ({ row: { original } }) => (
      <div className="flex flex-col items-start gap-1">
        <DateCell value={original.lastSeenAt} />
        <TrackingBadge value={original.tracking} />
        <span className="text-xs text-muted-foreground tabular-nums">
          {seenIn(original)}
        </span>
      </div>
    ),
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
