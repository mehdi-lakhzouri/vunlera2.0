import { CirclePause, Radio, TriangleAlert } from "lucide-react"

import { AttackProgress } from "@/components/scans/detail/attack-progress"
import { SignInState } from "@/components/scans/detail/sign-in-state"
import { alertsIn } from "@/components/scans/list/scan-cells"
import { formatDuration, STEPS, stepsOf } from "@/components/scans/scan-meta"
import { ScanTrack } from "@/components/scans/scan-track"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { Scan } from "@/lib/api/models"

/** Above this, something other than the queue may hold the scan. */
const LONG_WAIT_MS = 30_000

const NUMBER = new Intl.NumberFormat("en-GB")

/** A scan from the queue to its end. Every figure is one that ZAP gave. */
export function LiveCard({
  scan,
  readAt,
  onStop,
}: {
  scan: Scan
  /** When the API gave it. */
  readAt: number
  /** Undefined: this user cannot, or it is already asked. */
  onStop?: () => void
}) {
  const { status, step, progress, durationSeconds, summary, queuedAt } = scan
  const alerts = summary && alertsIn(summary)
  const stopping = status === "CANCEL_REQUESTED"
  const queued = status === "QUEUED"
  const waits = queued && !!queuedAt && readAt - Date.parse(queuedAt) > LONG_WAIT_MS

  return (
    <Card className="border border-primary/30 ring-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Radio className="size-4.5 text-primary" aria-hidden="true" />
          <span aria-live="polite">
            {stopping
              ? "Stopping"
              : step
                ? STEPS[step].doing
                : queued
                  ? "Waiting for its turn"
                  : "Starting"}
          </span>
        </CardTitle>
        <CardDescription>
          {stopping
            ? "ZAP finishes its current request, then gives back what it found."
            : queued
              ? "ZAP runs one scan at a time. This page follows it by itself."
              : progress === null
                ? "ZAP gives no figure for this step."
                : `${progress}% of this step, as ZAP estimates it.`}
        </CardDescription>
        {onStop ? (
          <CardAction>
            <Button variant="outline" size="sm" onClick={onStop}>
              <CirclePause data-icon="inline-start" /> Stop scan
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        {scan.effectiveConfiguration ? (
          <ScanTrack
            steps={stepsOf(scan.effectiveConfiguration)}
            current={step}
            progress={progress}
          />
        ) : null}
        <dl className="flex flex-wrap gap-x-10 gap-y-3">
          <Figure
            label="Time so far"
            value={durationSeconds === null ? null : formatDuration(durationSeconds)}
          />
          <Figure label="Requests in ZAP" value={asText(summary?.messages)} />
          {alerts === null ? null : (
            <Figure label="ZAP alerts so far" value={asText(alerts)} />
          )}
          {step === "PASSIVE_SCAN" ? (
            <Figure
              label="Answers left to analyse"
              value={asText(summary?.pendingAnalysis)}
            />
          ) : null}
        </dl>
        {summary?.attack ? <AttackProgress live attack={summary.attack} /> : null}
        {summary?.signIn ? (
          <SignInState
            live
            signIn={summary.signIn}
            profile={scan.effectiveConfiguration?.authentication?.name}
          />
        ) : null}
        {waits ? (
          <Alert className="border-yellow-500/40 bg-yellow-500/10">
            <TriangleAlert />
            <AlertTitle>It has waited longer than usual</AlertTitle>
            <AlertDescription>
              A sign-in test may be using ZAP, or the scan worker may be stopped. If
              nothing changes within 10 minutes, the scan ends by itself and says so.
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  )
}

const asText = (value: number | null | undefined) =>
  value === null || value === undefined ? null : NUMBER.format(value)

const Figure = ({ label, value }: { label: string; value: string | null }) => (
  <div>
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="mt-0.5 text-xl font-semibold tabular-nums">{value ?? "—"}</dd>
  </div>
)
