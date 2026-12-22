"use client"

import { PowerOff } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { PROFILES, PROVIDERS, ProviderMark } from "@/components/ai/ai-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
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
import { useAiSummary } from "@/lib/api/ai"

/** For those who cannot change the settings: which model does what. */
export function SummaryPanel() {
  const summary = useAiSummary()

  if (summary.error && !summary.data) {
    return (
      <AiLoadError error={summary.error} onRetry={() => void summary.refetch()} />
    )
  }
  if (!summary.data) {
    return <Skeleton className="h-64 rounded-3xl" aria-busy="true" />
  }

  return (
    <div className="enter-up space-y-4">
      {summary.data.enabled ? null : (
        <Alert variant="destructive">
          <PowerOff />
          <AlertTitle>AI is turned off</AlertTitle>
          <AlertDescription>An administrator stopped every AI call.</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        {summary.data.tasks.map(({ name, available, model, providerType }) => (
          <Card key={name}>
            <CardHeader>
              <CardTitle>{PROFILES[name].label}</CardTitle>
              <CardDescription>{PROFILES[name].description}</CardDescription>
              <CardAction>
                <Badge variant={available ? "secondary" : "outline"}>
                  {available ? "Available" : "Unavailable"}
                </Badge>
              </CardAction>
            </CardHeader>
            <CardContent className="flex items-center gap-3 text-sm">
              {model && providerType ? (
                <>
                  <ProviderMark type={providerType} />
                  <div className="min-w-0">
                    <p className="truncate font-medium">{model}</p>
                    <p className="text-muted-foreground">{PROVIDERS[providerType].label}</p>
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground">No model chosen yet.</p>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  )
}
