"use client"

import dynamic from "next/dynamic"
import Link from "next/link"
import {
  Blocks,
  BookOpenCheck,
  CheckCircle2,
  CircleAlert,
  CircleDashed,
  ListChecks,
  ShieldAlert,
} from "lucide-react"

import { LoadError } from "@/components/shared/load-error"
import { StatCard } from "@/components/shared/stat-card"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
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
import { useZapSummary } from "@/lib/api/zap"
import { useZapPoliciesSync, useZapPolicyStats } from "@/lib/api/zap-policies"
import { useZapRulesSync, useZapRuleStats } from "@/lib/api/zap-rules"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import { formatRelativeTime } from "@/lib/utils"

/** Loaded apart: the library behind it is only used here. */
const AddOnsChart = dynamic(
  () => import("@/components/zap/add-ons-chart").then((file) => file.AddOnsChart),
  { ssr: false, loading: () => <Skeleton className="h-60 rounded-2xl" /> },
)

/** What a test can count on: how much is known of ZAP, and what is left to do. */
export function ZapOverview() {
  const summary = useZapSummary()
  const rules = useZapRuleStats()
  const policies = useZapPolicyStats()

  const capabilities = summary.data?.capabilities
  const usable = capabilities?.filter(({ available }) => available).length
  const usablePolicies = policies.data?.byStatus.find(
    ({ status }) => status === "AVAILABLE",
  )?.count
  const serious = rules.data?.byRisk.find(({ risk }) => risk === "HIGH")?.count

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          href={tabHref(ZAP_PAGE, "rules")}
          icon={BookOpenCheck}
          label="Alerts it can raise"
          value={rules.data?.available}
          hint={rules.data && `From ${rules.data.plugins} scan rules`}
          failed={!!rules.error}
        />
        <StatCard
          href={tabHref(ZAP_PAGE, "rules")}
          icon={ShieldAlert}
          label="High-risk alerts"
          value={rules.data && (serious ?? 0)}
          hint="The most serious weaknesses"
          failed={!!rules.error}
        />
        <StatCard
          href={tabHref(ZAP_PAGE, "policies")}
          icon={ListChecks}
          label="Policies ready to use"
          value={policies.data && (usablePolicies ?? 0)}
          hint={policies.data && `Of ${policies.data.total} in ZAP`}
          failed={!!policies.error}
        />
        <StatCard
          href={tabHref(ZAP_PAGE, "capabilities")}
          icon={Blocks}
          label="Capabilities available"
          value={summary.data && usable}
          hint={
            capabilities?.length
              ? `Of ${capabilities.length} that Vunlera uses`
              : "Known once ZAP is checked"
          }
          failed={!!summary.error}
        />
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Where the alerts come from</CardTitle>
            <CardDescription>Available alerts, by ZAP add-on.</CardDescription>
          </CardHeader>
          <CardContent>
            {rules.data ? (
              rules.data.available > 0 ? (
                <AddOnsChart byAddOn={rules.data.byAddOn} />
              ) : (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Known once the rules are synchronized.
                </p>
              )
            ) : rules.error ? (
              <LoadError error={rules.error} onRetry={() => void rules.refetch()} />
            ) : (
              <Skeleton className="h-60 rounded-2xl" />
            )}
          </CardContent>
        </Card>
        <Readiness />
      </div>
    </>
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
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>Ready to scan</CardTitle>
        <CardDescription>What a scan needs from ZAP, in order.</CardDescription>
      </CardHeader>
      <CardContent>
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
      </CardContent>
    </Card>
  )
}
