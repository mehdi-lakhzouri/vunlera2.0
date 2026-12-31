import Link from "next/link"
import type { LucideIcon } from "lucide-react"

import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"

/** In place of a figure that nobody can give yet. */
export const NOT_KNOWN = "—"

/** One figure of the first row. In colour when it asks for attention. */
export function Kpi({
  title,
  value,
  loading = false,
  description,
  icon: Icon,
  tone,
  href,
  pressed,
  onPress,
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
  /** In place of a link: narrows the list below to what is counted. */
  onPress?: () => void
  pressed?: boolean
}) {
  const alarming = value ? tone : undefined
  return (
    <Card
      className={cn(
        "relative h-full border border-zinc-200/90 shadow-[0_2px_5px_rgba(0,0,0,0.10)] ring-0 transition-all dark:border-white/10 dark:ring-0",
        (href || onPress) &&
          "focus-within:ring-3 focus-within:ring-ring/30 hover:-translate-y-0.5 hover:shadow-md",
        alarming === "critical" && "border-red-300/90 dark:border-red-500/35",
        alarming === "warning" && "border-amber-300/90 dark:border-amber-500/35",
        pressed && "border-primary bg-primary/5 dark:border-primary",
      )}
    >
      {/* As high as two lines, so that the figures of a row stay on one line. */}
      <CardHeader className="min-h-11.5">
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
      <CardContent>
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
            {value?.toLocaleString("en-GB") ?? NOT_KNOWN}
          </p>
        )}
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        {href ? (
          <Link
            href={href}
            className="absolute inset-0 outline-none"
            aria-label={title}
          />
        ) : onPress ? (
          <button
            type="button"
            aria-pressed={pressed}
            aria-label={`Only show: ${title}`}
            onClick={onPress}
            className="absolute inset-0 cursor-pointer outline-none"
          />
        ) : null}
      </CardContent>
    </Card>
  )
}

/** The first row of a page: as many figures as fit, the same everywhere. */
export const KpiRow = ({
  className,
  children,
  stagger = true,
}: {
  className?: string
  children: React.ReactNode
  stagger?: boolean
}) => (
  <div
    className={cn(
      "enter-none grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6",
      stagger && "stagger-pop",
      className,
    )}
  >
    {children}
  </div>
)
