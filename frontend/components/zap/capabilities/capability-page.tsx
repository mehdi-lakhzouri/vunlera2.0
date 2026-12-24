"use client"

import { SearchX } from "lucide-react"

import { DetailPage, DetailPageFallback } from "@/components/shared/detail-page"
import { EmptyState } from "@/components/shared/empty-state"
import {
  CapabilityBadges,
  CapabilityHow,
  CapabilityMissing,
  CapabilityNeeds,
  CapabilityPlace,
  CapabilityRelated,
  CapabilityUse,
} from "@/components/zap/capabilities/capability-details"
import { capabilityOf } from "@/components/zap/capabilities/capability-meta"
import { useCapabilities } from "@/components/zap/capabilities/use-capabilities"
import { DocumentationButton } from "@/components/zap/rules/rule-details"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"

const BACK = { href: tabHref(ZAP_PAGE, "capabilities"), label: "All capabilities" }

/** Everything known of one capability. `slug`: as in its address. */
export function CapabilityPage({ slug }: { slug: string }) {
  const { capabilities, loading, error, refetch } = useCapabilities()
  const wanted = capabilityOf(slug)
  const capability = capabilities.find(({ name }) => name === wanted)
  if (!capability) {
    return loading || error ? (
      <DetailPageFallback
        error={error}
        onRetry={() => void refetch()}
        back={BACK}
        missing={UNKNOWN}
      />
    ) : (
      <EmptyState {...UNKNOWN} />
    )
  }

  return (
    <DetailPage
      back={BACK}
      icon={capability.icon}
      title={capability.label}
      description={capability.description}
      badges={<CapabilityBadges capability={capability} />}
      actions={<DocumentationButton href={capability.documentationUrl} />}
    >
      <CapabilityMissing capability={capability} />
      <div className="grid items-start gap-5 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-5 lg:col-span-2">
          <CapabilityHow capability={capability} />
          <CapabilityUse capability={capability} />
          <CapabilityNeeds capability={capability} />
        </div>
        <div className="flex min-w-0 flex-col gap-5">
          <CapabilityPlace capability={capability} capabilities={capabilities} />
          <CapabilityRelated name={capability.name} />
        </div>
      </div>
    </DetailPage>
  )
}

const UNKNOWN = {
  icon: SearchX,
  title: "This capability is not known",
  description: "What ZAP can do is read when its connection is checked.",
}
