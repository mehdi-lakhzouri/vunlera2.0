import { alertsIn, RISKS } from "@/components/scans/list/scan-cells"
import { ZapRiskBadge } from "@/components/shared/badges"
import { formatDate } from "@/lib/utils"
import { formatSize, type ReportContent } from "@/lib/zap-report"

const plural = (value: number, one: string) =>
  `${value} ${value === 1 ? one : `${one}s`}`

/** What a report holds, read in the browser before it is sent. */
export function ReportDetails({
  size,
  content,
}: {
  size: number
  /** Nothing when the file is not a report of ZAP. */
  content: ReportContent | null | undefined
}) {
  const facts = [
    formatSize(size),
    content && `ZAP ${content.version ?? ""}`.trim(),
    content?.generatedAt && formatDate(content.generatedAt),
  ]
  return (
    <>
      <p className="text-xs text-muted-foreground tabular-nums">
        {facts.filter(Boolean).join(" · ")}
      </p>
      {content ? (
        <div className="mt-2 flex flex-col gap-2 border-t pt-3 text-xs tabular-nums">
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground">
              {plural(alertsIn(content) ?? 0, "alert")}
            </span>{" "}
            on {plural(content.sites, "site")}
          </p>
          <ul className="flex flex-wrap gap-x-3 gap-y-1.5">
            {RISKS.filter(([, key]) => content.alerts[key] > 0).map(([risk, key]) => (
              <li key={risk} className="flex items-center gap-1.5">
                <ZapRiskBadge value={risk} /> {content.alerts[key]}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </>
  )
}
