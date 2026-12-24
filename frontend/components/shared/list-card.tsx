import { Clock, type LucideIcon } from "lucide-react"

import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { cn, formatRelativeTime } from "@/lib/utils"

/** One entry of a list seen as cards: the same frame for all of them. */
export function ListCard({
  icon: Icon,
  muted = false,
  title,
  subtitle,
  menu,
  badges,
  note,
  updatedAt,
  footer,
  children,
}: {
  icon: LucideIcon
  /** No longer in use. */
  muted?: boolean
  title: string
  subtitle: string
  menu: React.ReactNode
  badges: React.ReactNode
  /** At the bottom, on the left. */
  note: React.ReactNode
  updatedAt?: string
  /** The main action, on the whole width. */
  footer: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <Card className="h-full transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5">
      <CardHeader>
        <span
          className={cn(
            "mb-2 flex size-11 items-center justify-center rounded-2xl shadow-sm",
            muted
              ? "bg-muted text-muted-foreground"
              : "bg-primary text-primary-foreground",
          )}
        >
          <Icon className="size-5" />
        </span>
        <CardAction>{menu}</CardAction>
        <CardTitle className="truncate text-base" title={title}>
          {title}
        </CardTitle>
        <CardDescription className="truncate font-mono text-xs">
          {subtitle}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">{badges}</div>
        {children}
        <div className="mt-auto flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span className="min-w-0 truncate">{note}</span>
          {updatedAt ? (
            <span className="flex shrink-0 items-center gap-1">
              <Clock className="size-3.5" /> {formatRelativeTime(updatedAt)}
            </span>
          ) : null}
        </div>
      </CardContent>
      <CardFooter>{footer}</CardFooter>
    </Card>
  )
}
