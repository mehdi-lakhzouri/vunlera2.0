"use client"

import * as React from "react"
import Link from "next/link"
import { ListChecks } from "lucide-react"

import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { ViewToggle, type View } from "@/components/data-table/view-toggle"
import { ZapPolicyStatusBadge } from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { PageHeader } from "@/components/shared/page-header"
import { SyncButton, useCatalogSync } from "@/components/zap/catalog"
import { PoliciesOverview } from "@/components/zap/policies/policies-overview"
import { PolicyCard } from "@/components/zap/policies/policy-card"
import {
  PolicyIcon,
  PolicySource,
  RuleCoverage,
  SOURCES,
} from "@/components/zap/policies/policy-meta"
import { PolicySheet } from "@/components/zap/policies/policy-sheet"
import { Button } from "@/components/ui/button"
import { useTarget } from "@/hooks/use-target"
import type {
  ZapPolicyItem,
  ZapPolicySource,
  ZapPolicyStatus,
} from "@/lib/api/models"
import {
  useSyncZapPolicies,
  useZapPolicies,
  useZapPolicyStats,
} from "@/lib/api/zap-policies"
import { useZapRulesSync } from "@/lib/api/zap-rules"
import { useSession } from "@/lib/auth/session"
import { returnFocusTo } from "@/lib/utils"

type Filters = {
  source: ZapPolicySource | undefined
  status: ZapPolicyStatus | undefined
}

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
  const [view, setView] = React.useState<View>("table")
  const details = useTarget<ZapPolicyItem>()
  const detailsTrigger = React.useRef<Element | null>(null)
  const catalogSync = useCatalogSync(useSyncZapPolicies())
  const stats = useZapPolicyStats()
  const rulesSync = useZapRulesSync()
  const needsRules = rulesSync.data && !rulesSync.data.lastSuccessAt

  const list = useListState<Filters>({
    filters: { source: undefined, status: undefined },
  })
  const query = useZapPolicies(list.params)

  const openDetails = (policy: ZapPolicyItem) => {
    detailsTrigger.current = document.activeElement
    details.show(policy)
  }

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
  ]

  const shared = {
    label: "ZAP policies",
    query,
    list,
    getRowId: ({ id }: ZapPolicyItem) => id,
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
    empty: {
      icon: ListChecks,
      title: "The catalog is empty",
      description: !canManage
        ? "It fills up once an administrator synchronizes it with ZAP."
        : needsRules
          ? "Policies are made of rules. Synchronize the rules of ZAP first, then come back here."
          : "Synchronize it to read the active scan policies of ZAP.",
      children: !canManage ? undefined : needsRules ? (
        <Button size="sm" asChild>
          <Link href="/zap-rules">Open ZAP rules</Link>
        </Button>
      ) : (
        <SyncButton {...catalogSync} />
      ),
    },
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="ZAP policies"
        description="Which attacks an active scan tries, and how hard. Read from ZAP, never changed."
      >
        <ViewToggle value={view} onChange={setView} />
        {canManage && !needsRules ? (
          <SyncButton {...catalogSync} variant="outline" />
        ) : null}
      </PageHeader>

      <PoliciesOverview
        stats={stats.data}
        status={list.filters.status}
        onStatusChange={(status) => list.setFilter("status", status)}
      />

      {view === "table" ? (
        <DataTable {...shared} columns={columns} onRowClick={openDetails} />
      ) : (
        <DataCards {...shared}>
          {(policy) => (
            <PolicyCard policy={policy} onOpen={() => openDetails(policy)} />
          )}
        </DataCards>
      )}

      {details.target ? (
        <PolicySheet
          key={details.target.id}
          policy={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
          onCloseAutoFocus={(event) => returnFocusTo(detailsTrigger.current)(event)}
        />
      ) : null}
    </div>
  )
}
