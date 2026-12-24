"use client"

import { Unplug } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { useZapSummary } from "@/lib/api/zap"

/** For those who do not manage ZAP: nothing, unless they cannot count on it. */
export function ZapSummary() {
  const { data, error, refetch } = useZapSummary()

  if (error && !data) {
    return <AiLoadError error={error} onRetry={() => void refetch()} />
  }
  if (!data || data.available) return null

  return (
    <Alert className="border-orange-500/40">
      <Unplug />
      <AlertTitle>ZAP is not available right now</AlertTitle>
      <AlertDescription>
        Tests that need it have to wait. An administrator can fix this.
      </AlertDescription>
    </Alert>
  )
}
