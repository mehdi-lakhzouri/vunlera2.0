"use client"

import { Bar, BarChart, LabelList, Pie, PieChart, XAxis, YAxis } from "recharts"

import { RISKS } from "@/components/scans/list/scan-cells"
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import { riskLevel } from "@/components/zap/zap-meta"
import type { FindingStats } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/** The colours of the badges. */
export const SEVERITY_CHART = {
  count: { label: "Findings" },
  HIGH: { label: "High", color: "var(--color-red-500)" },
  MEDIUM: { label: "Medium", color: "var(--color-orange-500)" },
  LOW: { label: "Low", color: "var(--color-yellow-500)" },
  INFORMATIONAL: { label: "Informational", color: "var(--color-sky-500)" },
} satisfies ChartConfig

function severityData(counts: FindingStats["severities"]) {
  return RISKS.map(([risk, key]) => ({
    severity: riskLevel(risk).label,
    count: counts[key],
    fill: SEVERITY_CHART[risk].color,
  }))
}

export function SeverityPie({
  counts,
  total,
}: Pick<FindingStats, "total"> & { counts: FindingStats["severities"] }) {
  const data = severityData(counts)
  return (
    <div className="@container">
      <div className="flex min-h-60 flex-col items-center justify-center gap-5 @min-[21rem]:flex-row @min-[21rem]:gap-4 @md:gap-6">
        <div className="relative aspect-square w-48 max-w-56 shrink-0 @min-[21rem]:w-2/5 @md:w-[44%]">
          <ChartContainer
            config={SEVERITY_CHART}
            className="size-full"
            aria-hidden="true"
          >
            <PieChart
              accessibilityLayer={false}
              margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
            >
              <Pie
                data={data}
                dataKey="count"
                nameKey="severity"
                startAngle={90}
                endAngle={-270}
                innerRadius="64%"
                outerRadius="100%"
                paddingAngle={2.5}
                cornerRadius={4}
                stroke="none"
                isAnimationActive={false}
              />
            </PieChart>
          </ChartContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-semibold tracking-tight tabular-nums">
              {total.toLocaleString()}
            </span>
            <span className="text-xs text-muted-foreground">Findings</span>
          </div>
        </div>
        <dl className="w-full max-w-72 divide-y divide-border/60 text-sm tabular-nums">
          {data.map(({ severity, count, fill }) => (
            <div key={severity} className="flex items-center gap-2 py-2.5">
              <dt className="flex flex-1 items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: fill }}
                />
                {severity}
              </dt>
              <dd className="font-medium">{count.toLocaleString()}</dd>
              <dd className="w-12 text-right text-xs text-muted-foreground">
                {((count / total) * 100).toFixed(1)}%
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

export function SeverityChart({
  counts,
  className,
}: {
  counts: FindingStats["severities"]
  className?: string
}) {
  const data = severityData(counts)
  return (
    <>
      <ChartContainer
        config={SEVERITY_CHART}
        className={cn("aspect-auto w-full", className)}
        aria-hidden="true"
      >
        <BarChart
          data={data}
          layout="vertical"
          margin={{ right: 40 }}
          accessibilityLayer={false}
        >
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis
            type="category"
            dataKey="severity"
            width={92}
            tickLine={false}
            axisLine={false}
            tick={{ fill: "var(--muted-foreground)" }}
          />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={18}>
            <LabelList dataKey="count" position="right" className="fill-foreground" />
          </Bar>
        </BarChart>
      </ChartContainer>
      <dl className="sr-only">
        {data.map(({ severity, count }) => (
          <div key={severity}>
            <dt>{severity}</dt>
            <dd>{count}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
