import Link from "next/link"
import { ArrowRight, type LucideIcon } from "lucide-react"

import { NOT_KNOWN } from "@/components/dashboard/scan-stats"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/** One figure of the first row. In colour when it asks for attention. */
export function Kpi({
  title,
  value,
  loading = false,
  description,
  icon: Icon,
  tone,
  href,
}: {
  title: string
  /** Undefined: not known. */
  value: number | undefined
  loading?: boolean
  description: string
  icon: LucideIcon
  /** Applied above zero. */
  tone?: "critical" | "warning"
  /** Undefined while the page behind it has no data. */
  href?: string
}) {
  const alarming = value ? tone : undefined
  return (
    <Card
      className={cn(
        "relative h-full border border-zinc-200/90 shadow-[0_2px_5px_rgba(0,0,0,0.10)] ring-0 transition-all dark:border-white/10 dark:ring-0",
        href &&
          "focus-within:ring-3 focus-within:ring-ring/30 hover:-translate-y-0.5 hover:shadow-md",
        alarming === "critical" && "border-red-300/90 dark:border-red-500/35",
        alarming === "warning" && "border-amber-300/90 dark:border-amber-500/35",
      )}
    >
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          {title}
        </CardTitle>
        <CardAction
          className={cn(
            "rounded-lg bg-zinc-100 p-2 text-zinc-500 dark:bg-white/5 dark:text-zinc-400",
            alarming === "critical" &&
              "bg-red-100 text-red-500 dark:bg-red-500/10 dark:text-red-400",
            alarming === "warning" &&
              "bg-amber-50 text-amber-500 dark:bg-amber-500/10 dark:text-amber-400",
          )}
        >
          <Icon aria-hidden className="size-4" />
        </CardAction>
      </CardHeader>
      <CardContent className="mt-auto">
        {loading ? (
          <Skeleton className="h-8 w-14" />
        ) : (
          <p
            className={cn(
              "text-2xl font-bold tabular-nums",
              value === undefined && "text-muted-foreground",
              alarming === "critical" && "text-red-600 dark:text-red-400",
              alarming === "warning" && "text-amber-600 dark:text-amber-400",
            )}
          >
            {value ?? NOT_KNOWN}
          </p>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        {href ? (
          <Link
            href={href}
            className="absolute inset-0 outline-none"
            aria-label={title}
          />
        ) : null}
      </CardContent>
    </Card>
  )
}

export function Panel({
  title,
  icon: Icon,
  description,
  link,
  badge,
  className,
  children,
}: {
  title: string
  icon?: LucideIcon
  description: string
  link?: { href: string; label: string }
  /** In place of the link. */
  badge?: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {Icon ? (
            <Icon aria-hidden className="size-4 text-muted-foreground" />
          ) : null}
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
        {link ? (
          <CardAction>
            <Button variant="outline" size="sm" asChild>
              <Link href={link.href} aria-label={`${title}: ${link.label}`}>
                {link.label} <ArrowRight className="size-3" />
              </Link>
            </Button>
          </CardAction>
        ) : badge ? (
          <CardAction>
            <Badge variant="outline">{badge}</Badge>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}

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
