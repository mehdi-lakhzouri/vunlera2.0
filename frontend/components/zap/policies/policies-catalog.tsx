"use client"

import * as React from "react"
import Link from "next/link"
import { Grid3x3, ListChecks } from "lucide-react"

import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { ViewToggle, type View } from "@/components/data-table/view-toggle"
import { ActionsMenu } from "@/components/shared/actions-menu"
import { ZapPolicyStatusBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { Learn, type Lesson } from "@/components/shared/learn"
import {
  SectionHeader,
  SyncButton,
  SyncedAt,
  SyncFailure,
  useCatalogSync,
} from "@/components/zap/catalog"
import {
  PoliciesOverview,
  type PolicyFilters,
} from "@/components/zap/policies/policies-overview"
import { PolicyCard } from "@/components/zap/policies/policy-card"
import { policyHref } from "@/components/zap/policies/policy-details"
import { PolicyMap } from "@/components/zap/policies/policy-map"
import {
  LIMITS,
  PolicyIcon,
  PolicySource,
  RuleCoverage,
  SOURCES,
} from "@/components/zap/policies/policy-meta"
import { PolicySheet } from "@/components/zap/policies/policy-sheet"
import { useCatalogActions } from "@/components/zap/use-catalog-actions"
import { Button } from "@/components/ui/button"
import { useAddressed, useKeepAddress } from "@/hooks/use-address"
import { useTarget } from "@/hooks/use-target"
import type {
  ZapPolicyItem,
  ZapPolicySource,
  ZapPolicyStatus,
} from "@/lib/api/models"
import {
  useSyncZapPolicies,
  useZapPolicies,
  useZapPoliciesSync,
  useZapPolicyStats,
} from "@/lib/api/zap-policies"
import { useZapRulesSync } from "@/lib/api/zap-rules"
import { useSession } from "@/lib/auth/session"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import { returnFocusTo } from "@/lib/utils"

const VIEWS = ["table", "cards", "map"] as const satisfies (View | "map")[]
const SOURCE_VALUES = Object.keys(SOURCES) as ZapPolicySource[]
const STATUS_VALUES: ZapPolicyStatus[] = [
  "AVAILABLE",
  "STALE",
  "INCOMPATIBLE",
  "UNAVAILABLE",
]

/** How ZAP can attack. Everyone reads it; administrators refresh it. */
export function PoliciesCatalog() {
  const canManage = useSession().can("zap:manage")
  const asked = useAddressed()
  const [view, setView] = React.useState(asked.oneOf("view", VIEWS) ?? "table")
  const details = useTarget<ZapPolicyItem>()
  const detailsTrigger = React.useRef<Element | null>(null)
  const actionsFor = useCatalogActions()
  const catalogSync = useCatalogSync(useSyncZapPolicies())
  const sync = useZapPoliciesSync()
  const stats = useZapPolicyStats()
  const rulesSync = useZapRulesSync()
  const needsRules = rulesSync.data && !rulesSync.data.lastSuccessAt

  const list = useListState<PolicyFilters>({
    search: asked.text("search"),
    filters: {
      source: asked.oneOf("source", SOURCE_VALUES),
      status: asked.oneOf("status", STATUS_VALUES),
    },
  })
  useKeepAddress(ZAP_PAGE, "policies", {
    view: view === "table" ? undefined : view,
    search: list.params.search,
    ...list.filters,
  })
  const query = useZapPolicies(list.params)

  const openDetails = (policy: ZapPolicyItem) => {
    detailsTrigger.current = document.activeElement
    details.show(policy)
  }
  const actions = (policy: ZapPolicyItem) =>
    actionsFor({
      href: policyHref(policy.id),
      copy: { label: "Copy name", value: policy.name },
      onOpen: () => openDetails(policy),
    })

  const columns: Column<ZapPolicyItem>[] = [
    {
      id: "name",
      header: "Policy",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.name}
          subtitle={original.description}
          media={<PolicyIcon />}
          onOpen={() => openDetails(original)}
        />
      ),
    },
    {
      id: "status",
      header: "Status",
      cell: ({ row }) => <ZapPolicyStatusBadge value={row.original.status} />,
    },
    {
      id: "rules",
      header: "Rules",
      cell: ({ row }) => <RuleCoverage policy={row.original} />,
    },
    {
      id: "source",
      header: "Likely origin",
      cell: ({ row }) => <PolicySource policy={row.original} />,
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

  const toolbar = {
    searchLabel: "Search by name or description",
    filters: (
      <>
        <FilterSelect
          label="Status"
          all="All statuses"
          options={STATUS_VALUES}
          value={list.filters.status}
          onChange={(value) => list.setFilter("status", value)}
        />
        <FilterSelect
          label="Likely origin"
          all="All origins"
          options={SOURCE_VALUES}
          value={list.filters.source}
          onChange={(value) => list.setFilter("source", value)}
          format={(value) => SOURCES[value].label}
        />
      </>
    ),
  }
  const empty = {
    icon: ListChecks,
    title: "The catalog is empty",
    description: !canManage
      ? "It fills up once an administrator synchronizes it with ZAP."
      : needsRules
        ? "Policies are made of rules. Synchronize the rules of ZAP first, then come back here."
        : "Synchronize it to read the active scan policies of ZAP.",
    children: !canManage ? undefined : needsRules ? (
      <Button size="sm" asChild>
        <Link href={tabHref(ZAP_PAGE, "rules")}>Open ZAP rules</Link>
      </Button>
    ) : (
      <SyncButton {...catalogSync} />
    ),
  }
  const shared = {
    label: "ZAP policies",
    query,
    list,
    ...toolbar,
    empty,
    getRowId: ({ id }: ZapPolicyItem) => id,
  }

  return (
    <>
      <SectionHeader
        title="Policies"
        description="Which attacks an active scan tries, and how hard. Read from ZAP, never changed."
      >
        <SyncedAt sync={sync.data} />
        <ViewToggle
          value={view}
          onChange={setView}
          extra={{ value: "map", label: "Compare", icon: Grid3x3 }}
        />
        {canManage && !needsRules ? (
          <SyncButton {...catalogSync} variant="outline" />
        ) : null}
      </SectionHeader>

      <SyncFailure sync={sync.data} isEmpty={!stats.data?.total} />
      {stats.data?.total === 0 ? null : (
        <PoliciesOverview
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
          {(policy) => (
            <PolicyCard
              policy={policy}
              actions={actions(policy)}
              onOpen={() => openDetails(policy)}
            />
          )}
        </DataCards>
      ) : (
        <PolicyMap
          query={query}
          list={list}
          toolbar={toolbar}
          empty={empty}
          onOpen={openDetails}
        />
      )}

      <Learn
        title="Understand the policies"
        description="How to read one, and what ZAP leaves unsaid."
        lessons={LESSONS}
      />

      {details.target ? (
        <PolicySheet
          key={details.target.id}
          policy={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
          onCloseAutoFocus={(event) => returnFocusTo(detailsTrigger.current)(event)}
        />
      ) : null}
    </>
  )
}

const LESSONS: Lesson[] = [
  {
    question: "What does a policy decide?",
    answer:
      "Which attacks an active scan tries, and how hard. It has no effect on the passive rules, which only read. Vunlera reads the policies from ZAP and never changes them.",
  },
  {
    question: "What is the strength of a rule?",
    answer:
      "The number of attacks that it tries. Low is faster, and can miss a weakness. High finds more, and takes longer. Insane is only for a small part of an application.",
  },
  {
    question: "What is the threshold of a rule?",
    answer:
      "How sure ZAP has to be before it reports something. Low reports more, with more false alarms. High reports less, and can miss a real weakness. Off: the rule does not run.",
  },
  ...Object.values(LIMITS).map(({ title, text }) => ({
    question: title,
    answer: text,
  })),
]
