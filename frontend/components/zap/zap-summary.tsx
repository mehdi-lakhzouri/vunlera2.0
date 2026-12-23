"use client"

import { Radar } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { CapabilityList } from "@/components/zap/capability-list"
import { Badge } from "@/components/ui/badge"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useZapSummary } from "@/lib/api/zap"

/** For those who do not manage ZAP: whether they can count on it, and for what. */
export function ZapSummary() {
  const { data, error, refetch } = useZapSummary()

  if (error && !data) {
    return <AiLoadError error={error} onRetry={() => void refetch()} />
  }
  if (!data) return <Skeleton className="h-64 rounded-3xl" aria-busy="true" />

  const { available, version, capabilities } = data
  return (
    <Card>
      <CardHeader>
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Radar className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <CardTitle>
              {available ? "ZAP is ready" : "ZAP is not available right now"}
            </CardTitle>
            <CardDescription>
              {available
                ? version && `Version ${version}`
                : "Tests that need it have to wait. An administrator can fix this."}
            </CardDescription>
          </div>
        </div>
        <CardAction>
          <Badge variant={available ? "secondary" : "outline"}>
            {available ? "Available" : "Unavailable"}
          </Badge>
        </CardAction>
      </CardHeader>
      {capabilities.length > 0 ? (
        <CardContent>
          <CapabilityList capabilities={capabilities} />
        </CardContent>
      ) : null}
    </Card>
  )
}
