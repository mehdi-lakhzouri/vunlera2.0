import {
  CircleAlert,
  CircleCheck,
  Info,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react"

import type { NotificationSeverity } from "@/lib/api/models"
import { cn } from "@/lib/utils"

const SEVERITIES: Record<
  NotificationSeverity,
  { icon: LucideIcon; tone: string }
> = {
  INFO: { icon: Info, tone: "bg-sky-500/10 text-sky-700 dark:text-sky-400" },
  SUCCESS: {
    icon: CircleCheck,
    tone: "bg-green-500/10 text-green-700 dark:text-green-400",
  },
  WARNING: {
    icon: TriangleAlert,
    tone: "bg-orange-500/10 text-orange-700 dark:text-orange-400",
  },
  ERROR: {
    icon: CircleAlert,
    tone: "bg-red-500/10 text-red-700 dark:text-red-400",
  },
}

export function SeverityIcon({
  severity,
  className,
}: {
  severity: NotificationSeverity
  className?: string
}) {
  const { icon: Icon, tone } = SEVERITIES[severity]
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-2xl",
        tone,
        className,
      )}
    >
      <Icon aria-hidden className="size-4.5" />
    </span>
  )
}
