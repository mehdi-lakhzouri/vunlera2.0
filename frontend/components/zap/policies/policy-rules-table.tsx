"use client"

import { useRouter } from "next/navigation"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { ZapRiskBadge } from "@/components/shared/badges"
import { RowTitle } from "@/components/shared/cells"
import { byRisk, ruleName } from "@/components/zap/policies/coverage"
import { levelLabel } from "@/components/zap/policies/policy-meta"
import {
  DefaultsNotice,
  NO_RULES,
  RuleProblems,
  RuleState,
  usePolicyRules,
} from "@/components/zap/policies/policy-rules"
import { ruleHref } from "@/components/zap/rules/rule-details"
import type { ZapPolicyRule } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/** The page of its first alert, which leads to the others. */
const pageOf = ({ alerts }: ZapPolicyRule) => alerts[0] && ruleHref(alerts[0].id)

const Level = ({ rule, value }: { rule: ZapPolicyRule; value: string }) => (
  <span
    className={cn(
      "text-sm",
      (!rule.enabled || value === "Policy default") && "text-muted-foreground",
    )}
  >
    {rule.enabled ? value : "—"}
  </span>
)

const COLUMNS: Column<ZapPolicyRule>[] = [
  {
    id: "name",
    header: "Rule",
    enableHiding: false,
    cell: ({ row: { original } }) => (
      <>
        <RowTitle
          title={ruleName(original)}
          subtitle={String(original.pluginId)}
          mono
          href={pageOf(original)}
        />
        <RuleProblems rule={original} />
      </>
    ),
  },
  {
    id: "state",
    header: "State",
    cell: ({ row }) => <RuleState on={row.original.enabled} />,
  },
  {
    id: "risk",
    header: "Highest risk",
    cell: ({ row }) => <ZapRiskBadge value={byRisk([row.original])[0].risk} />,
  },
  {
    id: "strength",
    header: "Strength",
    cell: ({ row: { original } }) => (
      <Level rule={original} value={levelLabel(original.attackStrength)} />
    ),
  },
  {
    id: "threshold",
    header: "Threshold",
    cell: ({ row: { original } }) => (
      <Level rule={original} value={levelLabel(original.alertThreshold)} />
    ),
  },
  {
    id: "alerts",
    header: "Alerts",
    cell: ({ row }) => (
      <span className="text-sm tabular-nums">{row.original.alerts.length}</span>
    ),
  },
  {
    id: "addOn",
    header: "Add-on",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">
        {row.original.addOnId ?? "—"}
      </span>
    ),
  },
]

/** The same as `PolicyRules`, with the width of a page. */
export function PolicyRulesTable({ policyId }: { policyId: string }) {
  const router = useRouter()
  const { list, query, toolbar } = usePolicyRules(policyId)
  return (
    <div className="space-y-4">
      <DefaultsNotice />
      <DataTable
        label="Rules of the policy"
        columns={COLUMNS}
        getRowId={({ pluginId }) => String(pluginId)}
        query={query}
        list={list}
        {...toolbar}
        empty={NO_RULES}
        canOpenRow={(rule) => !!pageOf(rule)}
        onRowClick={(rule) => router.push(pageOf(rule))}
      />
    </div>
  )
}
