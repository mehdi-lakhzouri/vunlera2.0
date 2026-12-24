import type { LucideIcon } from "lucide-react"

import { NOT_KNOWN } from "@/components/shared/kpi"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

export function EmptyRow({
  icon: Icon,
  text,
  compact = false,
}: {
  icon: LucideIcon
  text: string
  compact?: boolean
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed px-4 text-center text-muted-foreground",
        compact ? "py-6" : "py-10",
      )}
    >
      <Icon aria-hidden className="size-5" />
      <p className="mt-2 text-sm">{text}</p>
    </div>
  )
}

export function RowSkeletons({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton key={index} className="h-14 rounded-lg" />
      ))}
    </div>
  )
}

export function Outcome({
  label,
  value,
  className,
}: {
  label: string
  value: number | undefined
  className: string
}) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-1 text-2xl font-semibold tabular-nums",
          value === undefined ? "text-muted-foreground" : className,
        )}
      >
        {value ?? NOT_KNOWN}
      </p>
    </div>
  )
}

export function StatPill({
  label,
  value,
}: {
  label: string
  value: number | undefined
}) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-muted/50 px-2.5 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value ?? NOT_KNOWN}</span>
    </div>
  )
}
