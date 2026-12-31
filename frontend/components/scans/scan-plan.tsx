import { STEPS, stepsOf } from "@/components/scans/scan-meta"
import type { ScanStep } from "@/lib/api/models"
import { formatSetting, SETTINGS, settingValue } from "@/lib/scan-settings"
import { cn } from "@/lib/utils"

type Plan = Parameters<typeof stepsOf>[0]

const SECTIONS = {
  TRADITIONAL_SPIDER: "traditionalSpider",
  CLIENT_SPIDER: "clientSpider",
  AJAX_SPIDER: "ajaxSpider",
  PASSIVE_SCAN: "passiveScan",
  ACTIVE_SCAN: "activeScan",
} as const

/** The two limits that say the most about a step: how long, and how far. */
function limitsOf(step: ScanStep, plan: Plan): string | null {
  const section = SECTIONS[step as keyof typeof SECTIONS]
  if (!section) return null
  return SETTINGS.filter(
    (setting) =>
      setting.section === section &&
      ["maxDurationMinutes", "maxWaitMinutes", "maxDepth"].includes(setting.key),
  )
    .flatMap((setting) => {
      const value = settingValue(plan, setting)
      if (value === undefined || !Number.isFinite(value)) return []
      const text = formatSetting(setting, value)
      return setting.key === "maxDepth" ? `${text} deep` : `up to ${text}`
    })
    .join(", ")
}

/** What a scan will do, from top to bottom: the same steps as when it runs. */
export function ScanPlan({
  plan,
  compact = false,
}: {
  plan: Plan
  /** Without what each step means. */
  compact?: boolean
}) {
  const steps = stepsOf(plan)
  return (
    <ol className="flex flex-col" aria-label="Steps of the scan">
      {steps.map((step, index) => {
        const { label, hint, icon: Icon } = STEPS[step]
        const limits = limitsOf(step, plan)
        return (
          <li
            key={step}
            className={cn("relative flex gap-3 last:pb-0", compact ? "pb-3" : "pb-4")}
          >
            {index < steps.length - 1 ? (
              <span
                aria-hidden="true"
                className="absolute top-8 bottom-0 left-3.5 w-px bg-border"
              />
            ) : null}
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary [&_svg]:size-3.5">
              <Icon aria-hidden="true" />
            </span>
            <div className="flex min-h-7 min-w-0 flex-col justify-center">
              <p className="text-sm font-medium">
                {label}
                {limits && !compact ? (
                  <span className="font-normal text-muted-foreground"> · {limits}</span>
                ) : null}
              </p>
              {compact && !limits ? null : (
                <p className="mt-0.5 text-xs text-pretty text-muted-foreground">
                  {compact ? limits : hint}
                </p>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
