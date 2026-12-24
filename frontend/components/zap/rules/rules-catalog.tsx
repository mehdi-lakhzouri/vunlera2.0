"use client"

import * as React from "react"
import { BookOpenCheck, SquareKanban } from "lucide-react"

import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { ViewToggle, type View } from "@/components/data-table/view-toggle"
import { ActionsMenu } from "@/components/shared/actions-menu"
import {
  AvailabilityBadge,
  ZapRiskBadge,
  ZapRuleTypeBadge,
} from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { Learn, type Lesson } from "@/components/shared/learn"
import {
  SectionHeader,
  SyncButton,
  SyncedAt,
  SyncFailure,
  useCatalogSync,
} from "@/components/zap/catalog"
import { GROUPINGS, type Grouping } from "@/components/zap/rules/board-groups"
import { RuleCard } from "@/components/zap/rules/rule-card"
import { ruleHref } from "@/components/zap/rules/rule-details"
import { RULE_TYPES, RuleIcon } from "@/components/zap/rules/rule-meta"
import { RuleSheet } from "@/components/zap/rules/rule-sheet"
import { RulesBoard } from "@/components/zap/rules/rules-board"
import { RulesOverview, type RuleFilters } from "@/components/zap/rules/rules-overview"
import { useCatalogActions } from "@/components/zap/use-catalog-actions"
import { MATURITIES, RISK_LEVELS } from "@/components/zap/zap-meta"
import { Input } from "@/components/ui/input"
import { useAddressed, useKeepAddress } from "@/hooks/use-address"
import { useDebounced } from "@/hooks/use-debounced"
import { useTarget } from "@/hooks/use-target"
import type { ZapRisk, ZapRuleItem, ZapRuleType } from "@/lib/api/models"
import {
  useSyncZapRules,
  useZapRules,
  useZapRulesSync,
  useZapRuleStats,
} from "@/lib/api/zap-rules"
import { useSession } from "@/lib/auth/session"
import { ZAP_PAGE } from "@/lib/navigation"
import { humanize, returnFocusTo } from "@/lib/utils"

const VIEWS = ["table", "cards", "board"] as const satisfies (View | "board")[]
const TYPES: ZapRuleType[] = ["ACTIVE", "PASSIVE"]
const RISKS: ZapRisk[] = ["HIGH", "MEDIUM", "LOW", "INFORMATIONAL"]
const GROUPING_IDS = Object.keys(GROUPINGS) as Grouping[]
const AVAILABILITIES = ["AVAILABLE", "UNAVAILABLE"] as const

/** What ZAP can detect. Everyone reads it; administrators refresh it. */
export function RulesCatalog() {
  const canManage = useSession().can("zap:manage")
  const asked = useAddressed()
  const [view, setView] = React.useState(asked.oneOf("view", VIEWS) ?? "table")
  const [grouping, setGrouping] = React.useState(
    asked.oneOf("group", GROUPING_IDS) ?? "risk",
  )
  const details = useTarget<ZapRuleItem>()
  const detailsTrigger = React.useRef<Element | null>(null)
  const actionsFor = useCatalogActions()
  const catalogSync = useCatalogSync(useSyncZapRules())
  const sync = useZapRulesSync()
  const stats = useZapRuleStats()

  const list = useListState<RuleFilters>({
    search: asked.text("search"),
    filters: {
      type: asked.oneOf("type", TYPES),
      risk: asked.oneOf("risk", RISKS),
      addOn: asked.text("addOn"),
      cwe: asked.text("cwe")?.replace(/\D/g, ""),
      availability: asked.oneOf("availability", AVAILABILITIES),
    },
  })
  const { availability, cwe, page, limit, ...params } = list.params
  useKeepAddress(ZAP_PAGE, "rules", {
    view: view === "table" ? undefined : view,
    group: view === "board" && grouping !== "risk" ? grouping : undefined,
    ...params,
    cwe,
    availability,
  })
  const settledCwe = useDebounced(cwe)
  const filters = {
    ...params,
    cwe: Number(settledCwe) || undefined,
    available: availability && availability === "AVAILABLE",
  }
  // The board reads all of them itself.
  const query = useZapRules({ ...filters, page, limit }, view !== "board")

  const openDetails = (rule: ZapRuleItem) => {
    detailsTrigger.current = document.activeElement
    details.show(rule)
  }
  const actions = (rule: ZapRuleItem) =>
    actionsFor({
      href: ruleHref(rule.id),
      copy: { label: "Copy reference", value: rule.alertRef },
      documentationUrl: rule.documentationUrl,
      onOpen: () => openDetails(rule),
    })

  const columns: Column<ZapRuleItem>[] = [
    {
      id: "name",
      header: "Rule",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.name}
          subtitle={original.alertRef}
          mono
          media={<RuleIcon type={original.ruleType} />}
          onOpen={() => openDetails(original)}
        />
      ),
    },
    {
      id: "risk",
      header: "Risk",
      cell: ({ row }) => <ZapRiskBadge value={row.original.risk} />,
    },
    {
      id: "type",
      header: "Type",
      cell: ({ row }) => <ZapRuleTypeBadge value={row.original.ruleType} />,
    },
    {
      id: "cwe",
      header: "CWE",
      cell: ({ row: { original } }) => (
        <span className="font-mono text-xs tabular-nums">
          {original.cweId ?? "—"}
        </span>
      ),
    },
    {
      id: "addOn",
      header: "Add-on",
      cell: ({ row: { original } }) => (
        <span className="font-mono text-xs text-muted-foreground">
          {original.addOnId ?? "—"}
        </span>
      ),
    },
    {
      id: "availability",
      header: "Availability",
      cell: ({ row }) => (
        <AvailabilityBadge
          value={row.original.available ? "AVAILABLE" : "UNAVAILABLE"}
        />
      ),
    },
    {
      id: "updatedAt",
      header: "Changed",
      cell: ({ row }) => <DateCell value={row.original.updatedAt} />,
    },
    {
      id: "actions",
      header: () => <span className="sr-only">Actions</span>,
      cell: ({ row: { original } }) => (
        <div className="text-right">
          <ActionsMenu
            label={`Actions for ${original.name}`}
            actions={actions(original)}
          />
        </div>
      ),
    },
  ]

  const addOns = (stats.data?.byAddOn ?? []).flatMap(({ addOnId }) => addOnId ?? [])
  const toolbar = {
    searchLabel: "Search by name or reference",
    filters: (
      <>
        <FilterSelect
          label="Type"
          all="All types"
          options={TYPES}
          value={list.filters.type}
          onChange={(value) => list.setFilter("type", value)}
        />
        <FilterSelect
          label="Risk"
          all="All risks"
          options={RISKS}
          value={list.filters.risk}
          onChange={(value) => list.setFilter("risk", value)}
        />
        <FilterSelect
          label="Add-on"
          all="All add-ons"
          options={addOns}
          value={list.filters.addOn}
          onChange={(value) => list.setFilter("addOn", value)}
          format={(value) => value}
        />
        <FilterSelect
          label="Availability"
          all="Any availability"
          options={AVAILABILITIES}
          value={list.filters.availability}
          onChange={(value) => list.setFilter("availability", value)}
        />
        <Input
          aria-label="CWE number"
          placeholder="CWE"
          inputMode="numeric"
          className="h-9 w-20"
          value={list.filters.cwe ?? ""}
          onChange={({ target }) =>
            list.setFilter(
              "cwe",
              target.value.replace(/\D/g, "").slice(0, 5) || undefined
            )
          }
        />
      </>
    ),
  }
  const empty = {
    icon: BookOpenCheck,
    title: "The catalog is empty",
    description: canManage
      ? "Synchronize it to read the rules installed in ZAP and their official documentation."
      : "It fills up once an administrator synchronizes it with ZAP.",
    children: canManage ? <SyncButton {...catalogSync} /> : undefined,
  }
  const shared = {
    label: "ZAP rules",
    query,
    list,
    ...toolbar,
    empty,
    getRowId: ({ id }: ZapRuleItem) => id,
  }

  return (
    <>
      <SectionHeader
        title="Rules"
        description="What the scanner looks for in your targets, and how to fix it."
      >
        <SyncedAt sync={sync.data} />
        <ViewToggle
          value={view}
          onChange={setView}
          extra={{ value: "board", label: "Board", icon: SquareKanban }}
        />
        {canManage ? <SyncButton {...catalogSync} variant="outline" /> : null}
      </SectionHeader>

      <SyncFailure sync={sync.data} isEmpty={!stats.data?.total} />
      {stats.data?.total === 0 ? null : (
        <RulesOverview
          stats={stats.data}
          loading={stats.isPending}
          filters={list.filters}
          onFilter={list.setFilter}
        />
      )}

      {view === "table" ? (
        <DataTable {...shared} columns={columns} onRowClick={openDetails} />
      ) : view === "cards" ? (
        <DataCards {...shared}>
          {(rule) => (
            <RuleCard
              rule={rule}
              actions={actions(rule)}
              onOpen={() => openDetails(rule)}
            />
          )}
        </DataCards>
      ) : (
        <RulesBoard
          filters={filters}
          grouping={grouping}
          onGroupingChange={setGrouping}
          list={list}
          toolbar={toolbar}
          empty={empty}
          actions={actions}
          onOpen={openDetails}
        />
      )}

      <Learn
        title="Understand the rules"
        description="The words of this page, in short."
        lessons={LESSONS}
      />

      {details.target ? (
        <RuleSheet
          key={details.target.id}
          rule={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
          onCloseAutoFocus={(event) => returnFocusTo(detailsTrigger.current)(event)}
        />
      ) : null}
    </>
  )
}

const Terms = ({ terms }: { terms: { term: string; text: string }[] }) => (
  <dl className="space-y-1.5">
    {terms.map(({ term, text }) => (
      <div key={term}>
        <dt className="inline font-medium text-foreground">{term}: </dt>
        <dd className="inline">{text}</dd>
      </div>
    ))}
  </dl>
)

const LESSONS: Lesson[] = [
  {
    question: "What is the difference between a rule and an alert?",
    answer:
      "A scan rule is a test that ZAP knows how to do. An alert is one thing that this test can report. One rule can raise several alerts: each has its own line here, with its own risk and its own fix.",
  },
  {
    question: "Why can't I move a card on the board?",
    answer:
      "The board sorts what ZAP says about its rules, and ZAP alone decides it. Group the cards by something else, fold the columns you do not need, or filter them. A stack holds the alerts of one scan rule: open it to see each of them.",
  },
  {
    question: "Active or passive?",
    answer: (
      <Terms
        terms={TYPES.map((type) => ({
          term: humanize(type),
          text: RULE_TYPES[type].text,
        }))}
      />
    ),
  },
  {
    question: "What do the risks mean?",
    answer: (
      <Terms
        terms={RISK_LEVELS.map(({ label, meaning }) => ({
          term: label,
          text: meaning,
        }))}
      />
    ),
  },
  {
    question: "What are CWE and WASC?",
    answer:
      "Two public catalogs that give a number to each kind of weakness. The number lets you compare the result of ZAP with that of another tool, or with an audit report.",
  },
  {
    question: "What does the maturity say?",
    answer: (
      <Terms
        terms={Object.entries(MATURITIES).map(([maturity, text]) => ({
          term: humanize(maturity),
          text,
        }))}
      />
    ),
  },
  {
    question: "What can ZAP not find?",
    answer:
      "Flaws in the logic of an application, such as a user who can open the invoice of another. No automated scan finds them: they need a manual test.",
  },
]
