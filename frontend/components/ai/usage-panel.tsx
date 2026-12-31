"use client"

import * as React from "react"
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Circle,
  Coins,
  OctagonPause,
  Timer,
  TriangleAlert,
} from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import {
  PROFILE_NAMES,
  ProviderMark,
  formatTokens,
  formatUsd,
} from "@/components/ai/ai-meta"
import { EmptyState } from "@/components/shared/empty-state"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from "@/components/ui/item"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  useAiModels,
  useAiPolicy,
  useAiProfiles,
  useAiProviders,
  useAiUsage,
} from "@/lib/api/ai"
import type { AiUsage } from "@/lib/api/models"
import { cn, formatDate, humanize } from "@/lib/utils"

export type AiTab = "overview" | "providers" | "models" | "profiles" | "policy"

const PERIODS = [7, 30, 90] as const

export function UsagePanel({ onOpen }: { onOpen: (tab: AiTab) => void }) {
  const [days, setDays] = React.useState<(typeof PERIODS)[number]>(30)
  const usage = useAiUsage(days)
  const policy = useAiPolicy()

  if (usage.error && !usage.data) {
    return <AiLoadError error={usage.error} onRetry={() => void usage.refetch()} />
  }

  return (
    <>
      <Setup onOpen={onOpen} />
      {policy.data && !policy.data.enabled ? (
        <Alert variant="destructive" className="border-destructive/40">
          <OctagonPause />
          <AlertTitle>Every AI call is stopped</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            Providers refuse nothing: Vunlera does not call them.
            <Button size="sm" variant="outline" onClick={() => onOpen("policy")}>
              Open Policy
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-medium">Usage</h2>
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          value={String(days)}
          onValueChange={(next) => next && setDays(Number(next) as typeof days)}
          aria-label="Period"
        >
          {PERIODS.map((period) => (
            <ToggleGroupItem key={period} value={String(period)} className="px-3">
              {period} days
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>

      {!usage.data || !policy.data ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-busy="true">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-32 rounded-3xl" />
          ))}
        </div>
      ) : (
        <div
          className={cn(
            "space-y-4 transition-opacity",
            usage.isPlaceholderData && "opacity-60",
          )}
        >
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            <BudgetCard
              label="Spent today"
              spent={usage.data.spentTodayUsd}
              limit={policy.data.dailyBudgetUsd}
            />
            <BudgetCard
              label="Spent this month"
              spent={usage.data.spentThisMonthUsd}
              limit={policy.data.monthlyBudgetUsd}
            />
            <Stat
              icon={Activity}
              label={`Calls, ${days} days`}
              value={usage.data.totals.attempts.toLocaleString("en-US")}
              detail={
                usage.data.totals.failures > 0
                  ? `${usage.data.totals.failures} failed (${Math.round((usage.data.totals.failures / usage.data.totals.attempts) * 100)}%)`
                  : "None failed"
              }
              alert={usage.data.totals.failures > 0}
            />
            <Stat
              icon={Timer}
              label="Average latency"
              value={
                usage.data.totals.averageLatencyMs === null
                  ? "—"
                  : `${usage.data.totals.averageLatencyMs.toLocaleString("en-US")} ms`
              }
              detail={`${formatTokens(usage.data.totals.inputTokens)} tokens in · ${formatTokens(usage.data.totals.outputTokens)} out`}
            />
          </div>
          {usage.data.totals.attempts === 0 ? (
            <Card>
              <CardContent>
                <EmptyState
                  icon={Coins}
                  title="No AI call in this period"
                  description="Connection tests and engine tasks appear here, with their tokens, cost and errors."
                />
              </CardContent>
            </Card>
          ) : (
            <>
              <DailyChart usage={usage.data} days={days} />
              <div className="grid gap-4 lg:grid-cols-2">
                <ByModel usage={usage.data} />
                <Errors usage={usage.data} />
              </div>
            </>
          )}
        </div>
      )}
    </>
  )
}

/** The order of a first configuration: each step needs the previous one. */
function Setup({ onOpen }: { onOpen: (tab: AiTab) => void }) {
  const providers = useAiProviders()
  const models = useAiModels()
  const profiles = useAiProfiles()
  if (!providers.data || !models.data || !profiles.data) return null

  const steps: { done: boolean; title: string; detail: string; tab: AiTab }[] = [
    {
      done: providers.data.length > 0,
      title: "Connect a provider",
      detail: "Use a cloud API key or connect a local Ollama server.",
      tab: "providers",
    },
    {
      done: models.data.length > 0,
      title: "Register its models",
      detail: "Well-known models need only their identifier.",
      tab: "models",
    },
    {
      done: providers.data.some(({ status }) => status === "CONNECTED"),
      title: "Test the connection",
      detail: "One tiny real request proves the key works.",
      tab: "providers",
    },
    {
      done: PROFILE_NAMES.every((name) =>
        profiles.data.some((profile) => profile.name === name),
      ),
      title: "Choose a model for each profile",
      detail: "Fast, Reasoning, Reporting and Embedding.",
      tab: "profiles",
    },
  ]
  const done = steps.filter((step) => step.done).length
  if (done === steps.length) return null
  const next = steps.findIndex((step) => !step.done)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Set up AI</CardTitle>
        <CardDescription>
          {done} of {steps.length} done. The engine runs AI tasks once every
          step is complete.
        </CardDescription>
        <CardAction>
          <Progress
            value={(done / steps.length) * 100}
            className="mt-2 w-28"
            aria-label="Setup progress"
          />
        </CardAction>
      </CardHeader>
      <CardContent>
        <ol className="grid gap-2 md:grid-cols-2 xl:grid-cols-4">
          {steps.map((step, index) => (
            <li key={step.title}>
              <button
                type="button"
                onClick={() => onOpen(step.tab)}
                aria-current={index === next ? "step" : undefined}
                className={cn(
                  "flex h-full w-full items-start gap-3 rounded-2xl border p-3 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/30",
                  index === next && "border-primary/40 bg-primary/5",
                )}
              >
                {step.done ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600 dark:text-green-400" />
                ) : (
                  <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                )}
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-sm font-medium",
                      step.done && "text-muted-foreground line-through",
                    )}
                  >
                    {step.title}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {step.detail}
                  </span>
                </span>
                {index === next ? (
                  <ArrowRight className="mt-0.5 size-4 shrink-0 text-primary" />
                ) : null}
              </button>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  )
}

function BudgetCard({
  label,
  spent,
  limit,
}: {
  label: string
  spent: number
  limit: number
}) {
  const share = limit > 0 ? Math.min(100, (spent / limit) * 100) : 100
  const tone =
    share >= 90 ? "*:bg-destructive" : share >= 70 ? "*:bg-orange-500" : ""
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{label}</p>
          <Coins className="size-4 text-muted-foreground" />
        </div>
        <p className="text-2xl font-semibold tabular-nums">{formatUsd(spent)}</p>
        <div className="space-y-1">
          <Progress value={share} className={tone} aria-label={`${label}, share of the budget`} />
          <p className="text-xs text-muted-foreground">
            {Math.round(share)}% of {formatUsd(limit)}
          </p>
        </div>
      </CardContent>
    </Card>
  )
}

function Stat({
  icon: Icon,
  label,
  value,
  detail,
  alert = false,
}: {
  icon: React.ComponentType<{ className?: string }>
  label: string
  value: string
  detail: string
  alert?: boolean
}) {
  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{label}</p>
          <Icon className="size-4 text-muted-foreground" />
        </div>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
        <p className={cn("text-xs text-muted-foreground", alert && "text-destructive")}>
          {detail}
        </p>
      </CardContent>
    </Card>
  )
}

/** The engine counts in UTC days: "2026-12-20" in the middle of that day. */
const dayLabel = (day: string) => formatDate(`${day}T12:00:00Z`)

/** One bar a day, days without calls included: gaps are information. */
function DailyChart({ usage, days }: { usage: AiUsage; days: number }) {
  const byDay = new Map(usage.byDay.map((day) => [day.day, day]))
  const today = new Date()
  const series = Array.from({ length: days }, (_, index) => {
    const date = new Date(today)
    date.setUTCDate(today.getUTCDate() - (days - 1 - index))
    const day = date.toISOString().slice(0, 10)
    return { day, entry: byDay.get(day) }
  })
  const highest = Math.max(...series.map(({ entry }) => entry?.costUsd ?? 0), 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Cost per day</CardTitle>
        <CardDescription>
          Estimated, in USD. Hover a bar for its calls and failures.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          role="list"
          aria-label="Cost per day"
          className="flex h-36 items-end gap-px"
        >
          {series.map(({ day, entry }) => {
            const cost = entry?.costUsd ?? 0
            const height = highest > 0 ? Math.max(cost > 0 ? 4 : 0, (cost / highest) * 100) : 0
            return (
              <Tooltip key={day}>
                <TooltipTrigger asChild>
                  <div
                    role="listitem"
                    tabIndex={0}
                    aria-label={`${dayLabel(day)}: ${formatUsd(cost)}, ${entry?.attempts ?? 0} calls`}
                    className="group flex h-full min-w-0 flex-1 items-end rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <div
                      className={cn(
                        "w-full rounded-t-sm bg-primary/70 transition-colors group-hover:bg-primary",
                        cost === 0 && "h-px bg-border",
                        entry && entry.failures > 0 && "bg-orange-500/80 group-hover:bg-orange-500",
                      )}
                      style={cost > 0 ? { height: `${height}%` } : undefined}
                    />
                  </div>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="font-medium">{dayLabel(day)}</p>
                  <p>
                    {formatUsd(cost)} · {entry?.attempts ?? 0} calls
                    {entry?.failures ? ` · ${entry.failures} failed` : ""}
                  </p>
                </TooltipContent>
              </Tooltip>
            )
          })}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted-foreground">
          <span>{dayLabel(series[0].day)}</span>
          <span>Today</span>
        </div>
      </CardContent>
    </Card>
  )
}

function ByModel({ usage }: { usage: AiUsage }) {
  const models = useAiModels()
  const providers = useAiProviders()
  const rows = usage.byModel.toSorted((a, b) => b.costUsd - a.costUsd)
  const total = rows.reduce((sum, row) => sum + row.costUsd, 0)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">By model</CardTitle>
        <CardDescription>Where the budget goes.</CardDescription>
      </CardHeader>
      <CardContent>
        <ItemGroup className="gap-2">
          {rows.map((row) => {
            const model = models.data?.find(({ id }) => id === row.modelId)
            const provider = providers.data?.find(({ id }) => id === model?.providerId)
            return (
              <Item key={row.modelId} variant="outline" size="sm">
                {provider ? (
                  <ProviderMark
                    type={provider.providerType}
                    className="size-8 rounded-xl text-[10px]"
                  />
                ) : null}
                <ItemContent className="min-w-0">
                  <ItemTitle className="w-full justify-between">
                    <span className="truncate">
                      {model?.displayName ?? "Removed model"}
                    </span>
                    <span className="tabular-nums">{formatUsd(row.costUsd)}</span>
                  </ItemTitle>
                  <Progress
                    value={total > 0 ? (row.costUsd / total) * 100 : 0}
                    className="h-1"
                    aria-label={`Share of the cost for ${model?.displayName ?? "a removed model"}`}
                  />
                  <ItemDescription className="text-xs">
                    {row.attempts} calls · {formatTokens(row.inputTokens + row.outputTokens)} tokens
                    {row.averageLatencyMs !== null ? ` · ${row.averageLatencyMs} ms` : ""}
                    {row.failures > 0 ? ` · ${row.failures} failed` : ""}
                  </ItemDescription>
                </ItemContent>
              </Item>
            )
          })}
        </ItemGroup>
      </CardContent>
    </Card>
  )
}

/** The six refusals before a call are Vunlera's own limits, not the provider. */
const OWN_LIMITS = new Set([
  "NOT_CONFIGURED",
  "AI_DISABLED",
  "TOO_MANY_TOKENS",
  "BUDGET_EXCEEDED",
  "TOO_MANY_REQUESTS",
  "TOO_MANY_CONCURRENT_REQUESTS",
])

function Errors({ usage }: { usage: AiUsage }) {
  const errors = usage.errors.toSorted((a, b) => b.count - a.count)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Errors</CardTitle>
        <CardDescription>
          Refused by a provider, or by Vunlera&apos;s own limits before calling one.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {errors.length === 0 ? (
          <p className="flex items-center gap-2 rounded-2xl border border-dashed p-6 text-sm text-muted-foreground">
            <CheckCircle2 className="size-4 text-green-600 dark:text-green-400" />
            No error in this period.
          </p>
        ) : (
          <ItemGroup className="gap-2">
            {errors.map(({ errorCode, count }) => (
              <Item key={errorCode} variant="outline" size="sm">
                <TriangleAlert className="size-4 shrink-0 text-orange-500" />
                <ItemContent>
                  <ItemTitle>{humanize(errorCode)}</ItemTitle>
                  <ItemDescription className="text-xs">
                    {OWN_LIMITS.has(errorCode) ? "Vunlera limit" : "Provider"}
                  </ItemDescription>
                </ItemContent>
                <Badge variant="secondary" className="tabular-nums">
                  {count}
                </Badge>
              </Item>
            ))}
          </ItemGroup>
        )}
      </CardContent>
    </Card>
  )
}
