"use client"

import { RefreshCw } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { AddOnsTable } from "@/components/zap/add-ons-table"
import { SectionHeader } from "@/components/zap/catalog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useRefreshZapAddOns,
  useZapAddOns,
  useZapSettings,
} from "@/lib/api/zap"
import { cn, formatRelativeTime } from "@/lib/utils"

/** Only for administrators. */
export function AddOnsPanel() {
  const { data, error, refetch } = useZapAddOns()
  return (
    <>
      <SectionHeader title="Add-ons" description="What is installed in ZAP.">
        <ReadAgain />
      </SectionHeader>
      {data ? (
        <AddOnsTable addOns={data.addOns} />
      ) : error ? (
        <AiLoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <Skeleton className="h-64 rounded-3xl" aria-busy="true" />
      )}
    </>
  )
}

/** How old the answer of ZAP is. The capabilities come from its add-ons. */
export function ReadAgain() {
  const { data: addOns } = useZapAddOns()
  const { data: settings } = useZapSettings()
  const refresh = useRefreshZapAddOns()
  if (!addOns?.retrievedAt) return null
  return (
    <>
      <span className="text-xs text-muted-foreground">
        {addOns.stale ? "Last known, read " : "Read "}
        {formatRelativeTime(addOns.retrievedAt)}
      </span>
      <Button
        variant="outline"
        size="sm"
        disabled={!settings?.enabled || refresh.isPending}
        aria-busy={refresh.isPending}
        onClick={() => refresh.mutate()}
      >
        <RefreshCw
          data-icon="inline-start"
          className={cn(refresh.isPending && "animate-spin")}
        />
        Read again
      </Button>
    </>
  )
}
