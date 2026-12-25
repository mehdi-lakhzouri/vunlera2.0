"use client"

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts"

import { RISKS, type FindingStats } from "@/components/dashboard/finding-stats"
import { NOT_KNOWN } from "@/components/shared/kpi"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"

const CONFIG = {
  CRITICAL: { label: "Critical", color: "oklch(0.577 0.245 27.325)" },
  HIGH: { label: "High", color: "oklch(0.7 0.2 40)" },
  MEDIUM: { label: "Medium", color: "oklch(0.8 0.2 80)" },
  LOW: { label: "Low", color: "oklch(0.6 0.15 220)" },
  INFO: { label: "Info", color: "oklch(0.6 0 0)" },
} as const satisfies ChartConfig

const MONTHS = 6

/** The axis of a chart that has nothing to show yet. */
function lastMonths(): { month: string }[] {
  const now = new Date()
  return Array.from({ length: MONTHS }, (_, index) => ({
    month: new Date(
      now.getFullYear(),
      now.getMonth() - (MONTHS - 1 - index),
    ).toLocaleDateString("en-GB", { month: "short" }),
  }))
}

export function RiskTrend({ data }: { data?: FindingStats["riskTrend"] }) {
  return (
    <div className="relative">
      <ChartContainer config={CONFIG} className="aspect-auto h-[240px] w-full">
        <BarChart data={data ?? lastMonths()} accessibilityLayer={!!data}>
          <CartesianGrid vertical={false} className="stroke-border" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} />
          <YAxis
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            width={32}
            domain={data ? undefined : [0, 4]}
          />
          {data ? <ChartTooltip content={<ChartTooltipContent />} /> : null}
          <ChartLegend content={<ChartLegendContent />} />
          {RISKS.map((risk, index) => (
            <Bar
              key={risk}
              dataKey={risk}
              stackId="risk"
              fill={`var(--color-${risk})`}
              radius={index === RISKS.length - 1 ? [4, 4, 0, 0] : undefined}
            />
          ))}
        </BarChart>
      </ChartContainer>
      {data ? null : (
        <p className="absolute inset-x-0 top-20 text-center text-sm text-muted-foreground">
          <span className="rounded-full bg-card px-3 py-1">
            No finding yet
          </span>
        </p>
      )}
    </div>
  )
}

export function FindingsBySeverity({
  counts,
}: {
  counts?: FindingStats["findingsBySeverity"]
}) {
  const known = !!counts && RISKS.some((risk) => counts[risk] > 0)
  return (
    <>
      <ChartContainer
        config={CONFIG}
        className="aspect-auto h-[170px] w-full"
        aria-hidden="true"
      >
        <PieChart accessibilityLayer={false}>
          <Pie
            // One grey ring without findings: a pie of zeros draws nothing.
            data={
              known
                ? RISKS.map((risk) => ({ risk, count: counts[risk] }))
                : [{ risk: "NONE", count: 1 }]
            }
            cx="50%"
            cy="50%"
            innerRadius={45}
            outerRadius={72}
            dataKey="count"
            nameKey="risk"
            isAnimationActive={known}
          >
            {known ? (
              RISKS.map((risk) => <Cell key={risk} fill={CONFIG[risk].color} />)
            ) : (
              <Cell fill="var(--muted)" />
            )}
          </Pie>
          {known ? (
            <ChartTooltip content={<ChartTooltipContent nameKey="risk" />} />
          ) : null}
        </PieChart>
      </ChartContainer>
      <dl className="mt-3 space-y-1.5">
        {RISKS.map((risk) => (
          <div
            key={risk}
            className="flex items-center justify-between text-sm"
          >
            <dt className="flex items-center gap-2 text-muted-foreground">
              <span
                aria-hidden
                className="size-2.5 rounded-full"
                style={{ backgroundColor: CONFIG[risk].color }}
              />
              {CONFIG[risk].label}
            </dt>
            <dd className="font-medium tabular-nums">
              {counts?.[risk] ?? NOT_KNOWN}
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}
