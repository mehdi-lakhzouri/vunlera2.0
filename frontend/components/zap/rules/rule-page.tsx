"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { SearchX } from "lucide-react"

import { DataTable, type Column } from "@/components/data-table/data-table"
import { useListState } from "@/components/data-table/use-list-state"
import {
  AvailabilityBadge,
  ZapPolicyStatusBadge,
  ZapRiskBadge,
  ZapRuleTypeBadge,
} from "@/components/shared/badges"
import { RowTitle } from "@/components/shared/cells"
import { DetailPage, DetailPageFallback } from "@/components/shared/detail-page"
import { Panel } from "@/components/shared/panel"
import { policyHref } from "@/components/zap/policies/policy-details"
import { levelLabel, PolicyIcon } from "@/components/zap/policies/policy-meta"
import { RuleState } from "@/components/zap/policies/policy-rules"
import {
  DocumentationButton,
  RuleFinding,
  RuleFix,
  RuleGlance,
  ruleHref,
  RuleInZap,
  RuleNature,
  RuleSources,
  RuleStandards,
} from "@/components/zap/rules/rule-details"
import { RULE_TYPES } from "@/components/zap/rules/rule-meta"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapPolicyItem, ZapPolicyRule, ZapRule } from "@/lib/api/models"
import { useZapPolicies, useZapPolicyRuleSets } from "@/lib/api/zap-policies"
import { useAllZapRules, useZapRule } from "@/lib/api/zap-rules"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"

const BACK = { href: tabHref(ZAP_PAGE, "rules"), label: "All rules" }

/** Everything known of one alert, on a page that one can share. */
export function RulePage({ id }: { id: string }) {
  const { data: rule, error, refetch } = useZapRule(id)
  if (!rule) {
    return (
      <DetailPageFallback
        error={error}
        onRetry={() => void refetch()}
        back={BACK}
        missing={{
          icon: SearchX,
          title: "This rule does not exist",
          description: "It may come from another ZAP. Look for it in the catalog.",
        }}
      />
    )
  }

  return (
    <DetailPage
      back={BACK}
      icon={RULE_TYPES[rule.ruleType].icon}
      title={rule.name}
      description={
        <>
          Alert <span className="font-mono">{rule.alertRef}</span>, raised by the scan
          rule {rule.pluginName}
        </>
      }
      badges={
        <>
          <ZapRiskBadge value={rule.risk} />
          <ZapRuleTypeBadge value={rule.ruleType} />
          <AvailabilityBadge value={rule.available ? "AVAILABLE" : "UNAVAILABLE"} />
        </>
      }
      actions={<DocumentationButton href={rule.documentationUrl} />}
    >
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <RuleNature rule={rule} />
          <RuleFinding rule={rule} />
          <RuleFix rule={rule} />
          <Siblings rule={rule} />
          {rule.ruleType === "ACTIVE" ? <PoliciesOfRule rule={rule} /> : null}
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <RuleGlance rule={rule} />
          <RuleStandards rule={rule} />
          <RuleSources rule={rule} />
          <RuleInZap rule={rule} />
        </div>
      </div>
    </DetailPage>
  )
}

/** One scan rule can raise several alerts. Nothing when this is the only one. */
function Siblings({ rule }: { rule: ZapRule }) {
  const { data } = useAllZapRules({ search: String(rule.pluginId) })
  const others = (data ?? []).filter(
    ({ id, pluginId }) => pluginId === rule.pluginId && id !== rule.id,
  )
  if (others.length === 0) return null
  return (
    <Panel
      title="What the same rule can also find"
      description={`The other alerts of ${rule.pluginName}.`}
    >
      <ul className="divide-y rounded-2xl border">
        {others.map(({ id, name, alertRef, risk }) => (
          <li
            key={id}
            className="flex items-center justify-between gap-3 px-4 py-2.5"
          >
            <span className="min-w-0">
              <Link
                href={ruleHref(id)}
                className="block rounded-sm text-sm font-medium break-words outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
              >
                {name}
              </Link>
              <span className="font-mono text-xs text-muted-foreground">
                {alertRef}
              </span>
            </span>
            <ZapRiskBadge value={risk} />
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** Each policy is asked how it sets this rule: ZAP has no list by rule. */
function PoliciesOfRule({ rule: { pluginId } }: { rule: ZapRule }) {
  const router = useRouter()
  const list = useListState({ filters: {} })
  const query = useZapPolicies(list.params)
  const policies = query.data?.data ?? []
  const sets = useZapPolicyRuleSets(policies.map(({ id }) => id))

  const settingOf = (
    policy: ZapPolicyItem,
    show: (rule: ZapPolicyRule) => React.ReactNode,
  ) => {
    const set = sets[policies.indexOf(policy)]
    if (!set?.data) {
      return set?.error ? (
        <span className="text-xs text-muted-foreground">Not loaded</span>
      ) : (
        <Skeleton className="h-5 w-16" />
      )
    }
    const setting = set.data.find((entry) => entry.pluginId === pluginId)
    return setting ? show(setting) : "—"
  }

  const columns: Column<ZapPolicyItem>[] = [
    {
      id: "name",
      header: "Policy",
      enableHiding: false,
      cell: ({ row: { original } }) => (
        <RowTitle
          title={original.name}
          media={<PolicyIcon />}
          href={policyHref(original.id)}
        />
      ),
    },
    {
      id: "state",
      header: "This rule",
      cell: ({ row }) =>
        settingOf(row.original, ({ enabled }) => <RuleState on={enabled} />),
    },
    {
      id: "strength",
      header: "Strength",
      cell: ({ row }) =>
        settingOf(row.original, ({ enabled, attackStrength }) =>
          enabled ? levelLabel(attackStrength) : "—",
        ),
    },
    {
      id: "threshold",
      header: "Threshold",
      cell: ({ row }) =>
        settingOf(row.original, ({ enabled, alertThreshold }) =>
          enabled ? levelLabel(alertThreshold) : "—",
        ),
    },
    {
      id: "status",
      header: "Status of the policy",
      cell: ({ row }) => <ZapPolicyStatusBadge value={row.original.status} />,
    },
  ]

  return (
    <Panel
      title="Which policies try it"
      description="An active scan only runs the rules that its policy turns on."
      link={{ href: `${tabHref(ZAP_PAGE, "policies")}&view=map`, label: "Compare" }}
    >
      <DataTable
        label="Policies and this rule"
        columns={columns}
        getRowId={({ id }) => id}
        query={query}
        list={list}
        searchLabel="Search a policy"
        empty={{
          icon: SearchX,
          title: "No policy is known",
          description: "They are read from ZAP in the Policies tab.",
        }}
        onRowClick={({ id }) => router.push(policyHref(id))}
      />
    </Panel>
  )
}
