import { count, TRACKINGS } from "@/components/findings/finding-meta"
import { AnalysisStateBadge, ProposedVerdictBadge } from "@/components/shared/badges"
import { Badge } from "@/components/ui/badge"
import type { FindingItem, FindingTracking } from "@/lib/api/models"

/** Without a colour: those tell the severity. */
export function TrackingBadge({ value }: { value: FindingTracking }) {
  const { label, icon: Icon } = TRACKINGS[value]
  return (
    <Badge variant="outline">
      <Icon aria-hidden="true" /> {label}
    </Badge>
  )
}

/** What the agent proposed last, and where it is when that is not the whole story. */
export function AiVerdict({
  finding: { aiVerdict, analysisState },
}: {
  finding: Pick<FindingItem, "aiVerdict" | "analysisState">
}) {
  return (
    <div className="flex flex-col items-start gap-1">
      {aiVerdict ? <ProposedVerdictBadge value={aiVerdict} /> : null}
      {aiVerdict && analysisState === "ANALYSED" ? null : (
        <AnalysisStateBadge value={analysisState} />
      )}
    </div>
  )
}

/** The page, without the site: the target already says it. The rest is on hover. */
export function WhereCell({
  finding: { url, method, param, siteWide },
}: {
  finding: Pick<FindingItem, "url" | "method" | "param" | "siteWide">
}) {
  const note = [siteWide && "The whole site", param && `Parameter ${param}`]
    .filter(Boolean)
    .join(" · ")
  return (
    <div className="max-w-36">
      <p className="truncate font-mono text-xs" title={url}>
        {method ? <span className="text-muted-foreground">{method} </span> : null}
        {pathOf(url)}
      </p>
      {note ? (
        <p className="truncate text-xs text-muted-foreground" title={note}>
          {note}
        </p>
      ) : null}
    </div>
  )
}

function pathOf(url: string) {
  if (!URL.canParse(url)) return url
  const { pathname, search } = new URL(url)
  return pathname + search
}

export const seenIn = ({
  occurrenceCount,
  scanCount,
}: Pick<FindingItem, "occurrenceCount" | "scanCount">) =>
  `${count(occurrenceCount, "alert")} in ${count(scanCount, "scan")}`
