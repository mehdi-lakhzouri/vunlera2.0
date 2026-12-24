"use client"

import Link from "next/link"
import { Blocks, RefreshCw } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { EmptyState } from "@/components/shared/empty-state"
import { AddOnsTable } from "@/components/zap/add-ons-table"
import { CapabilityList } from "@/components/zap/capability-list"
import { SectionHeader } from "@/components/zap/catalog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import {
  useRefreshZapAddOns,
  useZapAddOns,
  useZapCapabilities,
  useZapSettings,
  useZapSummary,
} from "@/lib/api/zap"
import { useSession } from "@/lib/auth/session"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import { cn, formatRelativeTime } from "@/lib/utils"

/* What ZAP is made of: read during a check, and kept since. */

/** What this ZAP can do. Administrators also learn what is missing. */
export const CapabilitiesPanel = () =>
  useSession().can("zap:manage") ? <AllCapabilities /> : <KnownCapabilities />

function AllCapabilities() {
  const query = useZapCapabilities()
  return (
    <>
      <CapabilitiesHeader>
        <ReadAgain />
      </CapabilitiesHeader>
      <Capabilities query={query} />
    </>
  )
}

function KnownCapabilities() {
  const query = useZapSummary()
  return (
    <>
      <CapabilitiesHeader />
      <Capabilities query={query} />
    </>
  )
}

const CapabilitiesHeader = ({ children }: { children?: React.ReactNode }) => (
  <SectionHeader
    title="Capabilities"
    description="What this ZAP can do, in the order of a test."
  >
    {children}
  </SectionHeader>
)

function Capabilities({
  query: { data, error, refetch },
}: {
  query: {
    data?: React.ComponentProps<typeof CapabilityList>
    error: Error | null
    refetch: () => unknown
  }
}) {
  if (data) {
    return data.capabilities.some(({ available }) => available) ? (
      <CapabilityList capabilities={data.capabilities} />
    ) : (
      <EmptyState
        icon={Blocks}
        title="Nothing is known yet"
        description="What ZAP can do is read when its connection is checked."
      >
        <Button size="sm" variant="outline" asChild>
          <Link href={tabHref(ZAP_PAGE, "overview")}>See the connection</Link>
        </Button>
      </EmptyState>
    )
  }
  return error ? (
    <AiLoadError error={error} onRetry={() => void refetch()} />
  ) : (
    <Skeleton className="h-64 rounded-3xl" aria-busy="true" />
  )
}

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
function ReadAgain() {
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
