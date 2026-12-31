import { Panel } from "@/components/shared/panel"
import { AgentRunStatusBadge, ProposedVerdictBadge, ReviewStateBadge } from "@/components/shared/badges"
import { Item, ItemContent, ItemGroup, ItemTitle } from "@/components/ui/item"
import type { Analysis } from "@/lib/api/models"
import { formatDateTime } from "@/lib/utils"

/** The latest analyses. Each one keeps its proposal and its decision. */
export const AnalysisHistory = ({
  items,
  shown,
  onShow,
}: {
  items: Analysis[]
  shown: string
  onShow: (id: string) => void
}) => (
  <Panel title="History" description="The latest first. An analysis never replaces another.">
    <ItemGroup className="gap-2">
      {items.map(({ id, status, createdAt, requestedBy, analysis }) => (
        <div key={id} role="listitem">
          <Item
            asChild
            size="sm"
            variant={id === shown ? "muted" : "outline"}
            className="cursor-pointer text-left hover:bg-muted"
          >
            <button
              type="button"
              aria-current={id === shown || undefined}
              onClick={() => onShow(id)}
            >
              <ItemContent>
                <ItemTitle>{formatDateTime(createdAt)}</ItemTitle>
                <span className="text-xs text-muted-foreground">
                  {requestedBy?.name ?? "Somebody who left"}
                </span>
                <span className="mt-1 flex flex-wrap gap-1.5">
                  {analysis ? (
                    <ProposedVerdictBadge value={analysis.proposedVerdict} />
                  ) : (
                    <AgentRunStatusBadge value={status} />
                  )}
                  {analysis?.reviewedVerdict ? (
                    <ReviewStateBadge value={analysis.reviewedVerdict} />
                  ) : null}
                </span>
              </ItemContent>
            </button>
          </Item>
        </div>
      ))}
    </ItemGroup>
  </Panel>
)
