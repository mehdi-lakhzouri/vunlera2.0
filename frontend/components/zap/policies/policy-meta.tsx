import {
  CircleCheck,
  Container,
  HelpCircle,
  ListChecks,
  Puzzle,
  RefreshCw,
  TriangleAlert,
  Unplug,
  type LucideIcon,
} from "lucide-react"

import type {
  ZapPolicyItem,
  ZapPolicyRule,
  ZapPolicySource,
  ZapPolicyStatus,
} from "@/lib/api/models"
import { cn, humanize } from "@/lib/utils"

export const SOURCES: Record<
  ZapPolicySource,
  { label: string; icon: LucideIcon }
> = {
  ADD_ON: { label: "ZAP add-on", icon: Puzzle },
  DOCKER_IMAGE: { label: "Docker image", icon: Container },
  UNKNOWN: { label: "Unknown origin", icon: HelpCircle },
}

/** What each status means. In the order of attention. */
export const STATUSES: Record<
  ZapPolicyStatus,
  { color: string; icon: LucideIcon; tone: string; title: string; text: string }
> = {
  AVAILABLE: {
    color: "bg-green-500",
    icon: CircleCheck,
    tone: "border-green-500/40 *:[svg]:text-green-600 dark:*:[svg]:text-green-400",
    title: "No problem found",
    text: "Every rule it turns on is installed in ZAP, with what it depends on.",
  },
  STALE: {
    color: "bg-yellow-500",
    icon: RefreshCw,
    tone: "border-yellow-500/40 *:[svg]:text-yellow-600 dark:*:[svg]:text-yellow-400",
    title: "ZAP changed since this policy was read",
    text: "What is shown here may no longer be true. Synchronize the policies to read them again.",
  },
  INCOMPATIBLE: {
    color: "bg-red-500",
    icon: TriangleAlert,
    tone: "border-red-500/40 *:[svg]:text-red-600 dark:*:[svg]:text-red-400",
    title: "Some of its rules may not run",
    text: "ZAP lacks them, or something they depend on. Each one is listed below.",
  },
  UNAVAILABLE: {
    color: "bg-muted-foreground/40",
    icon: Unplug,
    tone: "*:[svg]:text-muted-foreground",
    title: "ZAP no longer has this policy",
    text: "This is how it was the last time ZAP had it.",
  },
}

/** What the API of ZAP leaves out. Said wherever it changes how to read a value. */
export const LIMITS = {
  defaults: {
    title: "“Policy default” hides a value",
    text: "Each policy has its own default strength and threshold, and ZAP does not tell them. Two policies can look the same here and still attack differently.",
  },
  source: {
    title: "The origin is deduced from the name",
    text: "ZAP does not tell where a policy comes from. If someone edited a published policy in ZAP without renaming it, it still shows the original publisher.",
  },
  compatibility: {
    title: "Compatibility covers installed rules only",
    text: "When a policy names a rule that ZAP has not installed, ZAP leaves it out without a word. A policy can therefore show no problem and still miss a rule.",
  },
} as const

/** Of a rule in a policy. ZAP does not tell what stands behind DEFAULT. */
export const levelLabel = (
  level: ZapPolicyRule["attackStrength"] | ZapPolicyRule["alertThreshold"]
) => (level === "DEFAULT" ? "Policy default" : humanize(level))

export const PolicyIcon = ({ className }: { className?: string }) => (
  <span
    className={cn(
      "flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground",
      className
    )}
  >
    <ListChecks className="size-4" aria-hidden="true" />
  </span>
)

export function PolicySource({
  policy: { source, sourceName },
}: {
  policy: Pick<ZapPolicyItem, "source" | "sourceName">
}) {
  const { label, icon: Icon } = SOURCES[source]
  return (
    <span className="flex min-w-0 items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block truncate">{label}</span>
        {sourceName ? (
          <span className="block truncate font-mono text-xs font-normal text-muted-foreground">
            {sourceName}
          </span>
        ) : null}
      </span>
    </span>
  )
}

/** How many of the installed rules the policy turns on. */
export function RuleCoverage({
  policy: { enabledRules, disabledRules, missingRules },
}: {
  policy: Pick<ZapPolicyItem, "enabledRules" | "disabledRules" | "missingRules">
}) {
  const total = enabledRules + disabledRules
  return (
    <div className="min-w-32 space-y-1.5">
      <p className="text-sm tabular-nums">
        <span className="font-medium">{enabledRules}</span>
        <span className="text-muted-foreground"> of {total} rules on</span>
      </p>
      <div
        aria-hidden="true"
        className="h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary"
          style={{ width: `${total ? (enabledRules / total) * 100 : 0}%` }}
        />
      </div>
      {missingRules > 0 ? (
        <p className="text-xs text-orange-700 dark:text-orange-400">
          {missingRules} missing in ZAP
        </p>
      ) : null}
    </div>
  )
}
