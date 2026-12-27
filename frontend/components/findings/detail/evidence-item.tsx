import Link from "next/link"

import { HttpExchange } from "@/components/findings/detail/http-exchange"
import { scanHref } from "@/components/scans/scan-meta"
import { ScannerNotes } from "@/components/scans/detail/scanner-notes"
import { ConfidenceBadge, EvidenceBadge, ZapRiskBadge } from "@/components/shared/badges"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import type { Finding, FindingEvidence, FindingExchange } from "@/lib/api/models"
import { formatDateTime } from "@/lib/utils"

const KINDS: Record<FindingExchange["kind"], string> = {
  OBSERVED: "What ZAP observed",
  ORIGINAL: "Before the attack",
}

/** What was kept of one alert. */
export function EvidenceItem({
  item,
  finding: { projectId, targetId },
}: {
  item: FindingEvidence
  finding: Pick<Finding, "projectId" | "targetId">
}) {
  const { alertId, scan, exchanges } = item
  return (
    <AccordionItem value={alertId}>
      <AccordionTrigger>
        <span className="flex min-w-0 flex-col gap-2">
          <span className="font-mono text-xs break-all">
            <span className="text-muted-foreground">{item.method}</span> {item.url}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-xs font-normal text-muted-foreground">
            <EvidenceBadge value={item.completeness} />
            <span>
              {scan.name}, {formatDateTime(item.seenAt)}
            </span>
          </span>
        </span>
      </AccordionTrigger>
      {/* The height of the shadcn one is fixed: what unfolds inside would be cut. */}
      <AccordionContent className="flex h-auto flex-col gap-4 [&_a]:no-underline [&_p:not(:last-child)]:mb-0">
        <DetailSection title="What ZAP reported">
          <ScannerNotes alert={item} />
          <DetailField label="ZAP severity">
            <ZapRiskBadge value={item.severity} />
          </DetailField>
          <DetailField label="ZAP confidence">
            <ConfidenceBadge value={item.confidence} />
          </DetailField>
          <DetailField label="Comes from" wide>
            <Link
              href={scanHref({ projectId, targetId, id: scan.id })}
              className="rounded-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
            >
              {scan.name}
            </Link>
            <span className="block text-xs font-normal text-muted-foreground">
              {scan.imported
                ? "A report of another ZAP, imported"
                : "A scan that Vunlera ran"}
              {scan.partial ? ". It did not look at everything" : null}
            </span>
          </DetailField>
        </DetailSection>
        <Exchanges item={item} exchanges={exchanges} />
      </AccordionContent>
    </AccordionItem>
  )
}

function Exchanges({
  item,
  exchanges,
}: {
  item: FindingEvidence
  exchanges: FindingExchange[]
}) {
  if (exchanges.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        The request and the answer were not kept for this alert. They are only kept for
        some of them, and older scans have none.
      </p>
    )
  }
  if (exchanges.length === 1) return <HttpExchange exchange={exchanges[0]} item={item} />
  return (
    <Tabs defaultValue={exchanges[0].kind} className="gap-4">
      <TabsList aria-label="Exchanges">
        {exchanges.map(({ kind }) => (
          <TabsTrigger key={kind} value={kind}>
            {KINDS[kind]}
          </TabsTrigger>
        ))}
      </TabsList>
      {exchanges.map((exchange) => (
        <TabsContent key={exchange.kind} value={exchange.kind}>
          <HttpExchange exchange={exchange} item={item} />
        </TabsContent>
      ))}
    </Tabs>
  )
}
