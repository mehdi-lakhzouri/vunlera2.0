import Link from "next/link"
import { ArrowRight, Bug } from "lucide-react"

import { AiVerdict, seenIn, TrackingBadge, WhereCell } from "@/components/findings/finding-cells"
import { findingHref } from "@/components/findings/finding-meta"
import { ActionsMenu, type Action } from "@/components/shared/actions-menu"
import { ConfidenceBadge, ReviewStateBadge, ZapRiskBadge } from "@/components/shared/badges"
import { ListCard } from "@/components/shared/list-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { FindingItem } from "@/lib/api/models"

/** A finding in the cards of the list. */
export function FindingCard({
  finding,
  actions,
}: {
  finding: FindingItem
  actions: Action[]
}) {
  const { title, projectName, targetName, cweId } = finding
  return (
    <ListCard
      icon={Bug}
      title={title}
      subtitle={`${projectName} / ${targetName}`}
      menu={<ActionsMenu label={`Actions for ${title}`} actions={actions} />}
      badges={
        <>
          <ZapRiskBadge value={finding.severity} />
          <TrackingBadge value={finding.tracking} />
          {cweId ? <Badge variant="secondary">CWE-{cweId}</Badge> : null}
        </>
      }
      note={seenIn(finding)}
      updatedAt={finding.lastSeenAt}
      footer={
        <Button variant="outline" size="sm" className="w-full" asChild>
          <Link href={findingHref(finding)} aria-label={`Open ${title}`}>
            Open <ArrowRight data-icon="inline-end" />
          </Link>
        </Button>
      }
    >
      <WhereCell finding={finding} />
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        ZAP confidence <ConfidenceBadge value={finding.confidence} />
      </p>
      <div className="flex items-start gap-2 text-xs text-muted-foreground">
        AI verdict <AiVerdict finding={finding} />
      </div>
      <p className="flex items-center gap-2 text-xs text-muted-foreground">
        Human decision <ReviewStateBadge value={finding.reviewState} />
      </p>
    </ListCard>
  )
}
