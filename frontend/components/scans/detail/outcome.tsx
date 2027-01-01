import {
  Archive,
  CirclePause,
  CircleX,
  FilePen,
  Rocket,
  TriangleAlert,
  WifiOff,
} from "lucide-react"

import {
  ERRORS,
  hasEnded,
  isPartial,
  skippedAdvice,
  WARNINGS,
} from "@/components/scans/scan-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { errorMessage } from "@/lib/api/errors"
import type { Scan } from "@/lib/api/models"
import { formatDate, formatDateTime } from "@/lib/utils"

/** What must be known before reading the results: what is missing, and why. */
export function Outcome({ scan, canEdit }: { scan: Scan; canEdit: boolean }) {
  const { status, error, summary, archivedAt } = scan
  const missing =
    summary?.warnings.map((warning) => {
      const known = WARNINGS[warning]
      const advice =
        warning === "ACTIVE_RULES_SKIPPED" ? skippedAdvice(scan.attackRules) : undefined
      return advice ? { ...known, advice } : known
    }) ?? []
  if (hasEnded(scan) && summary?.pendingAnalysis) {
    missing.push(notAnalysed(summary.pendingAnalysis))
  }
  return (
    <>
      {archivedAt ? (
        <Alert className="border-orange-500/30 bg-orange-500/10">
          <Archive />
          <AlertTitle>This scan is archived</AlertTitle>
          <AlertDescription>
            Put away on {formatDate(archivedAt)}. Its results stay here to read.
          </AlertDescription>
        </Alert>
      ) : null}
      {status === "DRAFT" ? <Draft canEdit={canEdit} /> : null}
      {status === "READY" && !archivedAt ? (
        <Alert className="border-sky-500/30 bg-sky-500/10">
          <Rocket />
          <AlertTitle>Ready to start</AlertTitle>
          <AlertDescription>
            Its configuration is frozen. Nothing was sent to the application yet.
          </AlertDescription>
        </Alert>
      ) : null}
      {error ? (
        <Alert variant="destructive" className="border-red-500/40 bg-red-500/10">
          <CircleX />
          <AlertTitle>{ERRORS[error].title}</AlertTitle>
          <AlertDescription>
            {/* In the words of the service: only it knows what was wrong. */}
            {error === "API_IMPORT_FAILED" && summary?.apiImport?.problem
              ? `${summary.apiImport.problem} `
              : null}
            {ERRORS[error].advice}
          </AlertDescription>
        </Alert>
      ) : null}
      {status === "CANCELLED" ? (
        <Alert>
          <CirclePause />
          <AlertTitle>Stopped before its end</AlertTitle>
          <AlertDescription>
            {summary
              ? "What ZAP had found is below. The rest of the application was not looked at."
              : "It had not begun: nothing was sent to the application."}
          </AlertDescription>
        </Alert>
      ) : null}
      {missing.length > 0 ? (
        <Alert className="border-yellow-500/40 bg-yellow-500/10">
          <TriangleAlert />
          <AlertTitle>
            {isPartial(scan) ? "These results are not complete" : "Good to know"}
          </AlertTitle>
          <AlertDescription>
            <ul className="flex flex-col gap-1.5">
              {missing.map(({ title, advice }) => (
                <li key={title}>
                  <span className="font-medium text-foreground">{title}.</span> {advice}
                </li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      ) : null}
    </>
  )
}

const Draft = ({ canEdit }: { canEdit: boolean }) => (
  <Alert>
    <FilePen />
    <AlertTitle>This is a draft</AlertTitle>
    <AlertDescription>
      {canEdit
        ? "Finish it to check the scope, the testing period and ZAP, then start it."
        : "A pentester of the project finishes it, then starts it."}
    </AlertDescription>
  </Alert>
)

const notAnalysed = (count: number) => ({
  title: `${count.toLocaleString("en-GB")} ${count === 1 ? "answer was" : "answers were"} not analysed`,
  advice: "Alerts may be missing.",
})

/** The page keeps what it had: it must say from when. */
export const NotRefreshed = ({ error, readAt }: { error: unknown; readAt: number }) => (
  <Alert className="border-orange-500/40 bg-orange-500/10">
    <WifiOff />
    <AlertTitle>This page cannot follow the scan right now</AlertTitle>
    <AlertDescription>
      {errorMessage(error)} What you see dates from{" "}
      {formatDateTime(new Date(readAt).toISOString())}. It tries again by itself.
    </AlertDescription>
  </Alert>
)
