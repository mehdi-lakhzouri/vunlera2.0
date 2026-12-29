"use client"

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { useReducedMotion } from "framer-motion"

import { SEVERITY_CHART } from "@/components/findings/list/severity-chart"
import { RISKS } from "@/components/scans/list/scan-cells"
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import type { MonthOfFindings } from "@/lib/api/findings"

const TICK = { fill: "var(--muted-foreground)" }

/** The findings seen for the first time in each month. */
export function RiskTrend({ months }: { months: MonthOfFindings[] }) {
  const reducedMotion = useReducedMotion()
  const data = months.map(({ start, severities }) => ({
    month: start.toLocaleDateString("en-GB", { month: "short" }),
    ...Object.fromEntries(RISKS.map(([risk, key]) => [risk, severities[key]])),
  }))
  return (
    <ChartContainer config={SEVERITY_CHART} className="aspect-auto h-60 w-full">
      <BarChart data={data} accessibilityLayer>
        <CartesianGrid vertical={false} className="stroke-border" />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tick={TICK} />
        <YAxis
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
          width={32}
          tick={TICK}
        />
        <ChartTooltip content={<ChartTooltipContent />} />
        {/* By severity, and not by name. */}
        <ChartLegend content={<ChartLegendContent />} itemSorter={null} />
        {RISKS.map(([risk]) => (
          <Bar
            key={risk}
            dataKey={risk}
            stackId="severity"
            fill={`var(--color-${risk})`}
            maxBarSize={48}
            isAnimationActive={!reducedMotion}
            animationDuration={550}
          />
        ))}
      </BarChart>
    </ChartContainer>
  )
}
