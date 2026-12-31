"use client"

import dynamic from "next/dynamic"
import Link from "next/link"
import {
  Blocks,
  BookOpenCheck,
  Bug,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  ListChecks,
  ShieldAlert,
  TriangleAlert,
  Workflow,
} from "lucide-react"

import { Kpi, KpiRow } from "@/components/shared/kpi"
import { LoadError } from "@/components/shared/load-error"
import { Panel } from "@/components/shared/panel"
import { CapabilityFlow } from "@/components/zap/capabilities/capability-flow"
import { useCapabilities } from "@/components/zap/capabilities/use-capabilities"
import { RISK_LEVELS } from "@/components/zap/zap-meta"
import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { Skeleton } from "@/components/ui/skeleton"
import type { ZapPolicyStatus, ZapRisk } from "@/lib/api/models"
import { useZapSummary } from "@/lib/api/zap"
import { useZapPoliciesSync, useZapPolicyStats } from "@/lib/api/zap-policies"
import { useZapRulesSync, useZapRuleStats } from "@/lib/api/zap-rules"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import { cn, formatRelativeTime } from "@/lib/utils"

/** Loaded apart: the library behind it is only used here. */
const AddOnsChart = dynamic(
  () => import("@/components/zap/add-ons-chart").then((file) => file.AddOnsChart),
  { ssr: false, loading: () => <Skeleton className="h-60 rounded-2xl" /> },
)

/** What a test can count on: how much is known of ZAP, and what is left to do. */
export function ZapOverview({ children }: { children?: React.ReactNode }) {
  const { capabilities, loading } = useCapabilities()
  const rules = useZapRuleStats()
  const policies = useZapPolicyStats()

  const ofRisk = (risk: ZapRisk | null) =>
    rules.data?.byRisk.find((entry) => entry.risk === risk)?.count ?? 0
  const inStatus = (...statuses: ZapPolicyStatus[]) =>
    policies.data?.byStatus
      .filter(({ status }) => statuses.includes(status))
      .reduce((total, { count }) => total + count, 0)
  const usable = capabilities.filter(({ available }) => available).length

  return (
    <>
      <KpiRow>
        <Kpi
          title="Alerts"
          value={rules.data?.available}
          loading={rules.isPending}
          description="That it can raise"
          icon={BookOpenCheck}
          href={RULES}
        />
        <Kpi
          title="High risk"
          value={rules.data && ofRisk("HIGH")}
          loading={rules.isPending}
          description="The most serious"
          icon={ShieldAlert}
          href={`${RULES}&risk=HIGH`}
        />
        <Kpi
          title="Scan rules"
          value={rules.data?.plugins}
          loading={rules.isPending}
          description="Raise these alerts"
          icon={Bug}
          href={RULES}
        />
        <Kpi
          title="Policies ready"
          value={inStatus("AVAILABLE")}
          loading={policies.isPending}
          description={
            policies.data ? `Of ${policies.data.total} in ZAP` : "Ways to attack"
          }
          icon={ListChecks}
          href={`${POLICIES}&status=AVAILABLE`}
        />
        <Kpi
          title="To check"
          value={inStatus("STALE", "INCOMPATIBLE")}
          loading={policies.isPending}
          description="Policies with a problem"
          icon={TriangleAlert}
          tone="warning"
          href={POLICIES}
        />
        <Kpi
          title="Capabilities"
          value={capabilities.length > 0 ? usable : undefined}
          loading={loading}
          description={
            capabilities.length > 0
              ? `Of ${capabilities.length} that Vunlera knows`
              : "Not read yet"
          }
          icon={Blocks}
          href={CAPABILITIES}
        />
      </KpiRow>

      {children}

      {capabilities.length > 0 ? (
        <Panel
          title="How this ZAP runs a test"
          description="Its steps, in order, and what does each of them."
          icon={Workflow}
          link={{ href: CAPABILITIES, label: "Details" }}
        >
          <CapabilityFlow capabilities={capabilities} compact />
        </Panel>
      ) : null}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Panel
          title="Where the alerts come from"
          description="Available alerts, by ZAP add-on."
          className="md:max-xl:col-span-2"
        >
          {rules.data ? (
            rules.data.available > 0 ? (
              <AddOnsChart byAddOn={rules.data.byAddOn} />
            ) : (
              <NoRules />
            )
          ) : rules.error ? (
            <LoadError error={rules.error} onRetry={() => void rules.refetch()} />
          ) : (
            <Skeleton className="h-60 rounded-2xl" />
          )}
        </Panel>
        <Panel
          title="How serious they are"
          description="Alerts by risk. Pick one to see its rules."
        >
          {rules.data?.total === 0 ? (
            <NoRules />
          ) : (
            <ul className="-mx-2 flex flex-col">
              {RISK_LEVELS.map(({ risk, label, color }) => (
                <li key={label}>
                  <RiskRow
                    label={label}
                    color={color}
                    count={ofRisk(risk)}
                    total={rules.data?.total ?? 0}
                    href={risk ? `${RULES}&risk=${risk}` : undefined}
                  />
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Readiness />
      </div>
    </>
  )
}

const RULES = tabHref(ZAP_PAGE, "rules")
const POLICIES = tabHref(ZAP_PAGE, "policies")
const CAPABILITIES = tabHref(ZAP_PAGE, "capabilities")

const NoRules = () => (
  <p className="py-10 text-center text-sm text-muted-foreground">
    Known once the rules are synchronized.
  </p>
)

function RiskRow({
  label,
  color,
  count,
  total,
  href,
}: {
  label: string
  color: string
  count: number
  total: number
  /** Undefined: the list cannot be narrowed to it. */
  href?: string
}) {
  const row = "grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3 px-2 py-1.5 text-sm"
  const content = (
    <>
      <span>{label}</span>
      <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
        <span
          className={cn("block h-full rounded-full", color)}
          style={{ width: `${total ? (count / total) * 100 : 0}%` }}
        />
      </span>
      <span className="text-right font-medium tabular-nums">{count}</span>
    </>
  )
  return href ? (
    <Link
      href={href}
      className={cn(
        row,
        "rounded-lg outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/30",
      )}
    >
      {content}
    </Link>
  ) : (
    <span className={row}>{content}</span>
  )
}

/** The three steps before a scan, in order: policies are made of rules. */
function Readiness() {
  const queries = [useZapSummary(), useZapRulesSync(), useZapPoliciesSync()] as const
  const [{ data: summary }, { data: rules }, { data: policies }] = queries
  const failed = queries.find(({ data, error }) => error && !data)

  const catalog = (sync: typeof rules | typeof policies) => ({
    done: !!sync?.lastSuccessAt,
    failed: sync?.status === "FAILED",
    detail: sync?.lastSuccessAt
      ? `Synchronized ${formatRelativeTime(sync.lastSuccessAt)}`
      : "Not synchronized yet",
  })
  const steps = [
    {
      tab: "overview",
      title: "Connection",
      done: !!summary?.available,
      failed: false,
      detail: summary?.available ? "ZAP answers" : "ZAP is not available",
    },
    { tab: "rules", title: "Rules", ...catalog(rules) },
    { tab: "policies", title: "Policies", ...catalog(policies) },
  ]

  return (
    <Panel title="Ready to scan" description="What a scan needs from ZAP, in order.">
      {summary && rules && policies ? (
        <ItemGroup className="gap-1">
          {steps.map(({ tab, title, done, failed, detail }) => (
            <Item key={tab} size="sm" role="listitem" className="px-0">
              <ItemMedia>
                {failed ? (
                  <CircleAlert
                    role="img"
                    aria-label="Last synchronization failed"
                    className="size-5 text-orange-600 dark:text-orange-400"
                  />
                ) : done ? (
                  <CheckCircle2
                    role="img"
                    aria-label="Done"
                    className="size-5 text-green-600 dark:text-green-500"
                  />
                ) : (
                  <CircleDashed
                    role="img"
                    aria-label="To do"
                    className="size-5 text-muted-foreground"
                  />
                )}
              </ItemMedia>
              <ItemContent>
                <ItemTitle>{title}</ItemTitle>
                <ItemDescription>
                  {detail}
                  {failed ? ". The last attempt failed." : null}
                </ItemDescription>
              </ItemContent>
              {tab === "overview" ? null : (
                <ItemActions>
                  <Button variant="ghost" size="sm" asChild>
                    <Link
                      href={tabHref(ZAP_PAGE, tab)}
                      aria-label={`Open ${title.toLowerCase()}`}
                    >
                      Open
                    </Link>
                  </Button>
                </ItemActions>
              )}
            </Item>
          ))}
        </ItemGroup>
      ) : failed ? (
        <LoadError error={failed.error} onRetry={() => void failed.refetch()} />
      ) : (
        <Skeleton className="h-44 rounded-2xl" aria-busy="true" />
      )}
    </Panel>
  )
}
