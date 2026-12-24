"use client"

import { Bar, BarChart, LabelList, XAxis, YAxis } from "recharts"

import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart"
import type { ZapRuleStats } from "@/lib/api/models"

const CONFIG = {
  count: { label: "Alerts", color: "var(--primary)" },
} satisfies ChartConfig

const SHOWN = 6

/** The largest add-ons, then all the others together. */
export function AddOnsChart({ byAddOn }: Pick<ZapRuleStats, "byAddOn">) {
  const sorted = byAddOn
    .map(({ addOnId, count }) => ({ name: addOnId ?? "Unknown", count }))
    .sort((a, b) => b.count - a.count)
  const others = sorted.slice(SHOWN)
  const bars = [
    ...sorted.slice(0, SHOWN),
    ...(others.length > 0
      ? [
          {
            name: `${others.length} more`,
            count: others.reduce((sum, { count }) => sum + count, 0),
          },
        ]
      : []),
  ]

  return (
    <>
      <ChartContainer
        config={CONFIG}
        aria-hidden="true"
        className="aspect-auto w-full"
        style={{ height: bars.length * 34 + 8 }}
      >
        <BarChart
          accessibilityLayer={false}
          data={bars}
          layout="vertical"
          margin={{ left: 0, right: 36, top: 0, bottom: 0 }}
        >
          <XAxis type="number" dataKey="count" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={120}
            tickLine={false}
            axisLine={false}
            tickMargin={8}
            tick={{ fill: "var(--muted-foreground)" }}
          />
          <ChartTooltip cursor={{ radius: 8 }} content={<ChartTooltipContent />} />
          <Bar
            dataKey="count"
            fill="var(--color-count)"
            radius={[0, 4, 4, 0]}
            barSize={18}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="count"
              position="right"
              offset={8}
              className="fill-foreground tabular-nums"
            />
          </Bar>
        </BarChart>
      </ChartContainer>
      {/* A table ignores the height of `sr-only`, and would stretch the page. */}
      <div className="sr-only">
        <table>
          <caption>Available alerts by ZAP add-on</caption>
          <tbody>
            {sorted.map(({ name, count }) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
