"use client"

import * as React from "react"
import { BookOpenCheck, RefreshCw } from "lucide-react"

import { DataCards } from "@/components/data-table/data-cards"
import { DataTable, type Column } from "@/components/data-table/data-table"
import { FilterSelect } from "@/components/data-table/filter-select"
import { useListState } from "@/components/data-table/use-list-state"
import { ViewToggle, type View } from "@/components/data-table/view-toggle"
import {
  AvailabilityBadge,
  ZapRiskBadge,
  ZapRuleTypeBadge,
} from "@/components/shared/badges"
import { DateCell, RowTitle } from "@/components/shared/cells"
import { PageHeader } from "@/components/shared/page-header"
import { RuleCard, RuleIcon } from "@/components/zap/rules/rule-card"
import { RuleSheet } from "@/components/zap/rules/rule-sheet"
import { RulesOverview } from "@/components/zap/rules/rules-overview"
import { useRulesSync } from "@/components/zap/rules/use-rules-sync"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useDebounced } from "@/hooks/use-debounced"
import { useTarget } from "@/hooks/use-target"
import type { ZapRisk, ZapRuleItem, ZapRuleType } from "@/lib/api/models"
import { useZapRules, useZapRuleStats } from "@/lib/api/zap-rules"
import { useSession } from "@/lib/auth/session"
import { cn, returnFocusTo } from "@/lib/utils"

type Availability = "AVAILABLE" | "UNAVAILABLE"

type Filters = {
  type: ZapRuleType | undefined
  risk: ZapRisk | undefined
  addOn: string | undefined
  /** Digits, as typed. */
  cwe: string | undefined
  availability: Availability | undefined
}

const TYPES: ZapRuleType[] = ["ACTIVE", "PASSIVE"]
const RISKS: ZapRisk[] = ["HIGH", "MEDIUM", "LOW", "INFORMATIONAL"]
const AVAILABILITIES: Availability[] = ["AVAILABLE", "UNAVAILABLE"]

/** What ZAP can detect. Everyone reads it; administrators refresh it. */
export function RulesCatalog() {
  const canManage = useSession().can("zap:manage")
  const [view, setView] = React.useState<View>("table")
  const details = useTarget<ZapRuleItem>()
  const detailsTrigger = React.useRef<Element | null>(null)
  const { sync, isSyncing } = useRulesSync()
  const stats = useZapRuleStats()

  const list = useListState<Filters>({
    filters: {
      type: undefined,
      risk: undefined,
      addOn: undefined,
      cwe: undefined,
      availability: undefined,
    },
  })
  const { availability, cwe, ...params } = list.params
  const settledCwe = useDebounced(cwe)
  const query = useZapRules({
    ...params,
    cwe: Number(settledCwe) || undefined,
    available: availability && availability === "AVAILABLE",
  })

  const openDetails = (rule: ZapRuleItem) => {
    detailsTrigger.current = document.activeElement
    details.show(rule)
  }

  const syncButton = (variant?: "outline") => (
    <Button
      size="sm"
      variant={variant}
      disabled={isSyncing}
      aria-busy={isSyncing}
      onClick={sync}
    >
      <RefreshCw className={cn("size-4", isSyncing && "animate-spin")} />
      {isSyncing ? "Synchronizing…" : "Synchronize"}
    </Button>
  )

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
  ]

  const addOns = (stats.data?.byAddOn ?? []).flatMap(({ addOnId }) => addOnId ?? [])
  const shared = {
    label: "ZAP rules",
    query,
    list,
    getRowId: ({ id }: ZapRuleItem) => id,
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
    empty: {
      icon: BookOpenCheck,
      title: "The catalog is empty",
      description: canManage
        ? "Synchronize it to read the rules installed in ZAP and their official documentation."
        : "It fills up once an administrator synchronizes it with ZAP.",
      children: canManage ? syncButton() : undefined,
    },
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="ZAP rules"
        description="What the scanner looks for in your targets, and how to fix it."
      >
        <ViewToggle value={view} onChange={setView} />
        {canManage ? syncButton("outline") : null}
      </PageHeader>

      <RulesOverview
        stats={stats.data}
        risk={list.filters.risk}
        onRiskChange={(risk) => list.setFilter("risk", risk)}
      />

      {view === "table" ? (
        <DataTable {...shared} columns={columns} onRowClick={openDetails} />
      ) : (
        <DataCards {...shared}>
          {(rule) => <RuleCard rule={rule} onOpen={() => openDetails(rule)} />}
        </DataCards>
      )}

      {details.target ? (
        <RuleSheet
          key={details.target.id}
          rule={details.target}
          open={details.open}
          onOpenChange={details.onOpenChange}
          onCloseAutoFocus={(event) => returnFocusTo(detailsTrigger.current)(event)}
        />
      ) : null}
    </div>
  )
}
