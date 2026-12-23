import * as React from "react"
import {
  Cpu,
  Loader2,
  Minus,
  Radar,
  ShieldAlert,
  X,
  type LucideIcon,
} from "lucide-react"

import { describeStatus, ZapStatusBadge } from "@/components/zap/zap-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import type { ZapSettings, ZapStatus } from "@/lib/api/models"
import { cn, formatDateTime, formatRelativeTime } from "@/lib/utils"

/** How the AI engine reaches ZAP, as the last check found it. */
export function ConnectionCard({
  settings,
  status,
  checking,
  menu,
  children,
}: {
  settings: ZapSettings
  status: ZapStatus
  checking: boolean
  menu: React.ReactNode
  /** What to do next. */
  children: React.ReactNode
}) {
  const { title, advice } = describeStatus(status.status)
  const when = (date: string | null) =>
    date ? (
      <time dateTime={date} title={formatDateTime(date)}>
        {formatRelativeTime(date)}
      </time>
    ) : (
      "Never"
    )

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg" aria-live="polite">
          {checking ? "Checking the connection…" : title}
        </CardTitle>
        <CardDescription className="max-w-prose">
          {checking ? (
            "ZAP has up to 20 seconds to answer."
          ) : (
            <>
              {status.message ? `${status.message} ` : null}
              {advice}
            </>
          )}
        </CardDescription>
        <CardAction>{menu}</CardAction>
      </CardHeader>
      <CardContent className="space-y-5">
        <Wire settings={settings} status={status} checking={checking} />

        {status.apiKeyRequired === false ? (
          <Alert className="border-yellow-500/40 bg-yellow-500/10">
            <ShieldAlert />
            <AlertTitle>ZAP also obeys callers without a key</AlertTitle>
            <AlertDescription>
              Anyone who reaches it can drive it. In ZAP, turn off “Disable the API
              key” in Options, then API.
            </AlertDescription>
          </Alert>
        ) : null}

        <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Fact label="Version" note={status.stale ? "Last known" : null}>
            {status.version ?? "Unknown"}
          </Fact>
          <Fact label="Time to answer">
            {settings.timeoutSeconds} s at most
          </Fact>
          <Fact label="Last check">{when(status.lastCheckedAt)}</Fact>
          <Fact label="Last success">{when(status.lastSuccessAt)}</Fact>
        </dl>
      </CardContent>
      <CardFooter className="flex-wrap gap-2 border-t">{children}</CardFooter>
    </Card>
  )
}

function Fact({
  label,
  note,
  children,
}: {
  label: string
  note?: string | null
  children: React.ReactNode
}) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 font-medium">
        {children}
        {note ? (
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
            {note}
          </span>
        ) : null}
      </dd>
    </div>
  )
}

/** The line between the two: whole, broken, or not known. */
function Wire({
  settings,
  status: { status, latencyMs },
  checking,
}: {
  settings: ZapSettings
  status: ZapStatus
  checking: boolean
}) {
  const answers = status === "CONNECTED" || status === "DEGRADED"
  const unknown =
    status === null || status === "DISABLED" || status === "NOT_CONFIGURED"
  const line = cn(
    "h-0 flex-1 border-t-2",
    checking || unknown
      ? "border-dashed border-muted-foreground/40"
      : answers
        ? status === "DEGRADED"
          ? "border-yellow-500"
          : "border-green-500"
        : "border-dashed border-destructive/60",
  )
  return (
    <div className="flex items-center rounded-2xl bg-muted/50 px-3 py-5 sm:px-6">
      <Node icon={Cpu} name="AI engine" detail="Vunlera" />
      <div className="flex min-w-14 flex-1 items-center" aria-hidden="true">
        <span className={line} />
        <span
          className={cn(
            "flex h-7 min-w-7 items-center justify-center rounded-full border bg-background px-2 text-xs font-medium tabular-nums",
            !checking && !answers && !unknown && "border-destructive/50 text-destructive",
          )}
        >
          {checking ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : answers ? (
            latencyMs === null ? "OK" : `${latencyMs} ms`
          ) : unknown ? (
            <Minus className="size-3.5 text-muted-foreground" />
          ) : (
            <X className="size-3.5" />
          )}
        </span>
        <span className={line} />
      </div>
      <Node
        icon={Radar}
        name="OWASP ZAP"
        detail={settings.baseUrl}
        mono
        badge={checking ? null : <ZapStatusBadge status={status} />}
        muted={!answers}
      />
    </div>
  )
}

function Node({
  icon: Icon,
  name,
  detail,
  mono,
  badge,
  muted,
}: {
  icon: LucideIcon
  name: string
  detail: string | null
  mono?: boolean
  badge?: React.ReactNode
  muted?: boolean
}) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 px-2 text-center sm:flex-row sm:text-left">
      <span
        className={cn(
          "flex size-11 shrink-0 items-center justify-center rounded-2xl",
          muted
            ? "bg-background text-muted-foreground ring-1 ring-border"
            : "bg-primary text-primary-foreground",
        )}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium">{name}</p>
        <p
          className={cn(
            "text-xs break-all text-muted-foreground",
            mono && "font-mono",
          )}
        >
          {detail}
        </p>
        {badge ? <div className="mt-1.5">{badge}</div> : null}
      </div>
    </div>
  )
}
