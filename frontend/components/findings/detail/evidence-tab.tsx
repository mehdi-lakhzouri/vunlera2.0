"use client"

import * as React from "react"
import { FileX, ShieldCheck } from "lucide-react"

import { AiLoadError } from "@/components/ai/ai-load-error"
import { TablePagination } from "@/components/data-table/table-pagination"
import { useListState } from "@/components/data-table/use-list-state"
import { EvidenceItem } from "@/components/findings/detail/evidence-item"
import { EmptyState } from "@/components/shared/empty-state"
import { Accordion } from "@/components/ui/accordion"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useAddressed, useKeepAddress } from "@/hooks/use-address"
import { useFindingEvidence } from "@/lib/api/findings"
import type { Finding } from "@/lib/api/models"
import type { NavItem } from "@/lib/navigation"
import { cn } from "@/lib/utils"

/** What was kept of each alert, or of the one that the address names. To read only. */
export function EvidenceTab({ finding, page }: { finding: Finding; page: NavItem }) {
  const asked = useAddressed()
  const list = useListState({ filters: { alert: asked.text("alert") }, limit: 5 })
  const { alert } = list.filters
  useKeepAddress(page, "evidence", { alert })
  const query = useFindingEvidence(finding.id, {
    page: list.page,
    limit: list.limit,
    alertId: alert,
  })
  const items = query.data?.data

  return (
    <>
      <Alert>
        <ShieldCheck />
        <AlertTitle>This text was written by the tested application</AlertTitle>
        <AlertDescription>
          It is shown as plain text and never run. Known secrets are masked, but a page
          can still hold personal data: share it with care.
        </AlertDescription>
      </Alert>
      {alert ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Only the evidence of one occurrence.
          </p>
          <Button variant="outline" size="sm" onClick={list.reset}>
            Show all the evidence
          </Button>
        </div>
      ) : null}
      {!items ? (
        query.error ? (
          <AiLoadError error={query.error} onRetry={() => void query.refetch()} />
        ) : (
          <div className="flex flex-col gap-3" aria-busy="true" aria-label="Loading">
            <Skeleton className="h-96 rounded-2xl" />
            <Skeleton className="h-16 rounded-2xl" />
          </div>
        )
      ) : items.length === 0 ? (
        <EmptyState
          icon={FileX}
          title={alert ? "No evidence for this occurrence" : "No evidence was kept"}
          description="ZAP left nothing to show, or the scan is older than the collection of evidence. That does not make it a false positive."
        />
      ) : (
        <>
          <Accordion
            // Another page, or another occurrence: its first one is open.
            key={items[0].alertId}
            type="multiple"
            defaultValue={[items[0].alertId]}
            className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}
          >
            {items.map((item) => (
              <EvidenceItem key={item.alertId} item={item} finding={finding} />
            ))}
          </Accordion>
          <TablePagination
            list={list}
            total={query.data?.meta.pagination?.total ?? 0}
            sizes={[5, 10, 20]}
          />
        </>
      )}
    </>
  )
}
