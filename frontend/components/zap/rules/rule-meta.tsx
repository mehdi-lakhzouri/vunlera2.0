import { Bug, Eye } from "lucide-react"

import type { ZapRuleType } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/** The same icons as the capabilities of ZAP: it attacks, or it reads. */
export const RULE_TYPES = {
  ACTIVE: {
    icon: Bug,
    title: "ZAP attacks to find it",
    text: "During an active scan, it sends crafted requests to the target and looks at how it reacts. Only use it on applications you are allowed to test.",
  },
  PASSIVE: {
    icon: Eye,
    title: "ZAP reads to find it",
    text: "It looks at the requests and answers that already go through ZAP. It sends nothing to the target, so it disturbs nothing.",
  },
} as const satisfies Record<ZapRuleType, unknown>

export function RuleIcon({
  type,
  className,
}: {
  type: ZapRuleType
  className?: string
}) {
  const { icon: Icon } = RULE_TYPES[type]
  return (
    <span
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground",
        className,
      )}
    >
      <Icon className="size-4" aria-hidden="true" />
    </span>
  )
}
