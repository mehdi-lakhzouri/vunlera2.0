"use client"

import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts"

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
const CONFIG = {
  count: { label: "Findings" },
  HIGH: { color: "var(--color-red-500)" },
  MEDIUM: { color: "var(--color-orange-500)" },
  LOW: { color: "var(--color-yellow-500)" },
  INFORMATIONAL: { color: "var(--color-sky-500)" },
} satisfies ChartConfig

export function SeverityChart({
  counts,
  className,
}: {
  counts: FindingStats["severities"]
  className?: string
}) {
  const data = RISKS.map(([risk, key]) => ({
    severity: riskLevel(risk).label,
    count: counts[key],
    fill: `var(--color-${risk})`,
  }))
  return (
    <>
      <ChartContainer
        config={CONFIG}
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
