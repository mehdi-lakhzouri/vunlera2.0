import { ServerOff } from "lucide-react"

import { LoadError } from "@/components/shared/load-error"
import { EmptyState } from "@/components/shared/empty-state"
import { Button } from "@/components/ui/button"
import { isAiUnavailable } from "@/lib/api/ai"

/** The AI engine being down is not a bug of this page: say so plainly. */
export function AiLoadError({
  error,
  onRetry,
}: {
  error: unknown
  onRetry: () => void
}) {
  if (!isAiUnavailable(error)) return <LoadError error={error} onRetry={onRetry} />
  return (
    <EmptyState
      icon={ServerOff}
      title="The AI engine is not reachable"
      description="The API cannot reach the Python service. This page comes back as soon as it runs again."
    >
      <Button variant="outline" size="sm" onClick={onRetry}>
        Try again
      </Button>
    </EmptyState>
  )
}
