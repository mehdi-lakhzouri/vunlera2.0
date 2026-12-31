import { Progress } from "@/components/ui/progress"
import type { ScanSummary } from "@/lib/api/models"

const NUMBER = new Intl.NumberFormat("en-GB")

/** The rules of the attack, as ZAP counts them. */
export function AttackProgress({
  live,
  attack: { requests, rulesTotal, rulesDone, rulesSkipped, currentRule },
}: {
  live: boolean
  attack: NonNullable<ScanSummary["attack"]>
}) {
  const over = rulesDone + rulesSkipped
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <p>
          <span className="font-medium tabular-nums">
            {over} of {rulesTotal} rules
          </span>
          <span className="text-muted-foreground tabular-nums">
            {rulesSkipped > 0 ? `, ${rulesSkipped} of them skipped` : null}
          </span>
        </p>
        <p className="text-muted-foreground tabular-nums">
          {NUMBER.format(requests)} {requests === 1 ? "request" : "requests"} sent by
          the attack
        </p>
      </div>
      <Progress
        aria-label="Rules of the attack"
        value={rulesTotal ? (over / rulesTotal) * 100 : 0}
      />
      {currentRule ? (
        <p className="truncate text-xs text-muted-foreground">
          {live ? "Now" : "Stopped during"}: {currentRule}
        </p>
      ) : null}
    </div>
  )
}

/** The calls that the attack asked the application to make. */
export function CallbackCounts({
  callbacks: { service, sent, received },
}: {
  callbacks: NonNullable<ScanSummary["callbacks"]>
}) {
  return (
    <p className="border-t pt-3 text-sm">
      <span className="font-medium">Callbacks</span>
      <span className="text-muted-foreground">
        , to {service === "PUBLIC" ? "a public server" : "ZAP itself"}:{" "}
      </span>
      {told(sent, received)}
    </p>
  )
}

function told(sent: number | null, received: number | null): string {
  if (sent === null || received === null) return "ZAP does not count them."
  if (sent === 0) return "no attack asked for a call."
  const asked = `${NUMBER.format(sent)} ${sent === 1 ? "attack" : "attacks"} asked for a call`
  return received === 0
    ? `${asked}, and none arrived. It proves nothing: the application may be unable to reach the server.`
    : `${asked}, and ${NUMBER.format(received)} arrived.`
}
