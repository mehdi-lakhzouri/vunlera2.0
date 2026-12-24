import Link from "next/link"
import { ArrowLeft, type LucideIcon } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { DetailIcon } from "@/components/shared/detail-sheet"
import { EmptyState } from "@/components/shared/empty-state"
import { Button } from "@/components/ui/button"
import { Card, CardHeader } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { isApiError } from "@/lib/api/errors"

interface Back {
  href: string
  label: string
}

/** The whole page of what a `DetailSheet` shows in short. */
export function DetailPage({
  back,
  icon: Icon,
  title,
  description,
  badges,
  actions,
  children,
}: {
  back: Back
  icon: LucideIcon
  title: string
  description: React.ReactNode
  badges: React.ReactNode
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="dashboard-enter flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackLink {...back} />
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      <Card>
        <CardHeader>
          <div className="flex items-start gap-4">
            <DetailIcon>
              <Icon aria-hidden="true" />
            </DetailIcon>
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight text-balance break-words">
                {title}
              </h1>
              <p className="mt-1 max-w-prose text-sm break-words text-muted-foreground">
                {description}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">{badges}</div>
            </div>
          </div>
        </CardHeader>
      </Card>
      {children}
    </div>
  )
}

const BackLink = ({ href, label }: Back) => (
  <Button variant="ghost" size="sm" asChild className="-ml-2">
    <Link href={href}>
      <ArrowLeft data-icon="inline-start" /> {label}
    </Link>
  </Button>
)

/** Until it is there: loading, gone, or failed. */
export function DetailPageFallback({
  error,
  onRetry,
  back,
  missing,
}: {
  error: unknown
  onRetry: () => void
  back: Back
  /** Said when the address leads to nothing. */
  missing: Omit<React.ComponentProps<typeof EmptyState>, "children">
}) {
  // 400: the address does not even hold an identifier.
  if (isApiError(error) && (error.status === 404 || error.status === 400)) {
    return (
      <EmptyState {...missing}>
        <BackLink {...back} />
      </EmptyState>
    )
  }
  if (error) return <AiLoadError error={error} onRetry={onRetry} />
  return (
    <div className="flex flex-col gap-5" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-8 w-28" />
      <Skeleton className="h-36 rounded-3xl" />
      <Skeleton className="h-32 rounded-3xl" />
      <Skeleton className="h-96 rounded-3xl" />
    </div>
  )
}
