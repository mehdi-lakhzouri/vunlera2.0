import {
  ERRORS,
  formatDuration,
  isPartial,
  STEPS,
  statusOf,
} from "@/components/scans/scan-meta"
import { StepBar } from "@/components/scans/scan-track"
import { ScanStatusBadge, ZapRiskBadge } from "@/components/shared/badges"
import { DateCell } from "@/components/shared/cells"
import { NOT_KNOWN } from "@/components/shared/kpi"
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card"
import { isActive } from "@/lib/api/scans"
import type { ScanItem, ScanSummary, ZapRisk } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/** The status, and why or how far. */
export function StatusCell({ scan }: { scan: ScanItem }) {
  const { step, progress, error, status } = scan
  return (
    <div className="flex max-w-60 min-w-44 flex-col items-start gap-1.5">
      <ScanStatusBadge value={statusOf(scan)} />
      {isActive(scan) ? (
        <div className="flex w-full flex-col gap-1">
          {step ? (
            <StepBar value={progress} label={STEPS[step].label} className="w-full" />
          ) : null}
          <p className="truncate text-xs text-muted-foreground tabular-nums">
            {status === "QUEUED" ? "Waiting for its turn" : step && STEPS[step].doing}
            {progress === null ? null : `, ${progress}%`}
          </p>
        </div>
      ) : error ? (
        <p
          className="w-full truncate text-xs text-muted-foreground"
          title={ERRORS[error].title}
        >
          {ERRORS[error].title}
        </p>
      ) : null}
    </div>
  )
}

/** From the most severe, as the API counts them. */
export const RISKS = [
  ["HIGH", "high"],
  ["MEDIUM", "medium"],
  ["LOW", "low"],
  ["INFORMATIONAL", "informational"],
] as const satisfies readonly [ZapRisk, string][]

export const alertsIn = ({ alerts }: Pick<ScanSummary, "alerts">) =>
  alerts && RISKS.reduce((total, [, key]) => total + alerts[key], 0)

const count = (value: number | null, one: string) =>
  `${value ?? NOT_KNOWN} ${value === 1 ? one : `${one}s`}`

const NotKnown = () => (
  <span className="text-xs text-muted-foreground">{NOT_KNOWN}</span>
)

/** What ZAP brought back. The alerts by severity, on hover or focus. */
export function ResultsCell({ scan }: { scan: ScanItem }) {
  const { summary } = scan
  if (!summary || isActive(scan)) return <NotKnown />
  const { alerts, resources } = summary
  if (!alerts && resources === null) return <NotKnown />
  const pages = (
    <span className="block text-xs text-muted-foreground tabular-nums">
      {scan.importedAt ? "from a report" : count(resources, "resource")}
      {/* "0 alerts" says nothing of the answers that were not analysed. */}
      {isPartial(scan) ? ", partial" : null}
    </span>
  )
  if (!alerts) return pages
  return (
    <HoverCard openDelay={150} closeDelay={50}>
      <HoverCardTrigger asChild>
        <button
          type="button"
          className="cursor-default rounded-sm text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          <span className="font-medium tabular-nums">
            {count(alertsIn(summary), "alert")}
          </span>
          {pages}
        </button>
      </HoverCardTrigger>
      <HoverCardContent align="start" className="w-60">
        <p className="mb-3 text-xs text-muted-foreground">
          As reported by ZAP. Nobody has checked them yet.
        </p>
        <RiskList alerts={alerts} />
      </HoverCardContent>
    </HoverCard>
  )
}

const RiskList = ({ alerts }: { alerts: NonNullable<ScanSummary["alerts"]> }) => (
  <dl className="flex flex-col gap-2">
    {RISKS.map(([risk, key]) => (
      <div
        key={risk}
        className={cn(
          "flex items-center justify-between",
          alerts[key] === 0 && "opacity-50",
        )}
      >
        <dt>
          <ZapRiskBadge value={risk} />
        </dt>
        <dd className="text-sm font-medium tabular-nums">{alerts[key]}</dd>
      </div>
    ))}
  </dl>
)

/** When it ran, and for how long. */
export function RunCell({ scan }: { scan: ScanItem }) {
  const { startedAt, importedAt, durationSeconds } = scan
  if (!startedAt) {
    return (
      <span className="text-xs text-muted-foreground">
        {importedAt ? "In another ZAP" : "Not run"}
      </span>
    )
  }
  return (
    <div className="flex flex-col">
      <DateCell value={startedAt} />
      {durationSeconds === null ? null : (
        <span className="text-xs text-muted-foreground tabular-nums">
          {formatDuration(durationSeconds)}
          {isActive(scan) ? " so far" : null}
        </span>
      )}
    </div>
  )
}
