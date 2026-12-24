import Link from "next/link"
import type { LucideIcon } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

/** One number, and the page that explains it. */
export function StatCard({
  href,
  icon: Icon,
  label,
  value,
  hint,
  failed,
}: {
  href: string
  icon: LucideIcon
  label: string
  /** Undefined while loading. */
  value: React.ReactNode
  hint?: string
  failed: boolean
}) {
  return (
    <Link
      href={href}
      className="rounded-3xl outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
    >
      <Card className="h-full transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5">
        <CardContent className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium text-muted-foreground">{label}</p>
            {value === undefined && !failed ? (
              <Skeleton className="mt-2 h-7 w-12" />
            ) : (
              <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
                {value ?? "—"}
              </p>
            )}
            {hint ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>
            ) : null}
          </div>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Icon className="size-4.5" aria-hidden="true" />
          </span>
        </CardContent>
      </Card>
    </Link>
  )
}
