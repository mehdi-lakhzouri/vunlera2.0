import { Badge } from "@/components/ui/badge"
import type { ZapCallbackService, ZapRisk, ZapStatusCode } from "@/lib/api/models"
import { cn } from "@/lib/utils"

type Tone = "good" | "warning" | "bad" | "idle"

const DOTS: Record<Tone, string> = {
  good: "bg-green-500",
  warning: "bg-yellow-500",
  bad: "bg-destructive",
  idle: "bg-muted-foreground",
}
const BADGES: Record<Tone, string> = {
  good: "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400",
  warning:
    "border-yellow-500/40 bg-yellow-500/10 text-yellow-700 dark:text-yellow-400",
  bad: "border-destructive/30 bg-destructive/10 text-destructive",
  idle: "text-muted-foreground",
}

/** Where a tested application calls, when an attack asks it to. */
export const CALLBACK_SERVICES: Record<ZapCallbackService, string> = {
  OFF: "Off",
  PRIVATE: "ZAP itself",
  PUBLIC: "A public server",
}

/**
 * What each status means, and what an administrator does about it. The service's
 * own message, when it has one, comes between the two.
 */
const STATUSES: Record<
  ZapStatusCode | "NOT_CHECKED",
  { label: string; tone: Tone; title: string; advice: string }
> = {
  CONNECTED: {
    label: "Connected",
    tone: "good",
    title: "ZAP is connected",
    advice: "It answers, accepts the key and has its essential add-ons.",
  },
  DEGRADED: {
    label: "Degraded",
    tone: "warning",
    title: "ZAP answers, but something is missing",
    advice: "Install the missing add-ons from the ZAP Marketplace, then check again.",
  },
  UNREACHABLE: {
    label: "Unreachable",
    tone: "bad",
    title: "No answer from ZAP",
    advice: "Check that ZAP is running, and that its address and port are right.",
  },
  AUTHENTICATION_FAILED: {
    label: "Key refused",
    tone: "bad",
    title: "The key does not work",
    advice: "Copy the key from ZAP, in Options, then API, and replace it here.",
  },
  TIMEOUT: {
    label: "Timed out",
    tone: "bad",
    title: "ZAP is too slow",
    advice: "Try again, or allow it more time in the connection.",
  },
  UNKNOWN_ERROR: {
    label: "Unexpected answer",
    tone: "bad",
    title: "The check ended in an unexpected way",
    advice: "Check that the address is really ZAP's, or replace the key.",
  },
  DISABLED: {
    label: "Disabled",
    tone: "idle",
    title: "ZAP is turned off",
    advice: "Vunlera does not call it. Its address and key are kept.",
  },
  NOT_CONFIGURED: {
    label: "Not configured",
    tone: "idle",
    title: "ZAP is not configured",
    advice: "Give its address and key to connect it.",
  },
  NOT_CHECKED: {
    label: "Not checked",
    tone: "idle",
    title: "The connection was not checked yet",
    advice: "Check it to know whether ZAP answers.",
  },
}

/** Null: not checked since the settings changed. */
export const describeStatus = (status: ZapStatusCode | null) =>
  STATUSES[status ?? "NOT_CHECKED"]

export function ZapStatusBadge({ status }: { status: ZapStatusCode | null }) {
  const { label, tone } = describeStatus(status)
  return (
    <Badge variant="outline" className={BADGES[tone]}>
      <span aria-hidden className={cn("size-1.5 rounded-full", DOTS[tone])} />
      {label}
    </Badge>
  )
}

/** From the most serious. `null`: the official documentation gives no rating. */
export const RISK_LEVELS: {
  risk: ZapRisk | null
  label: string
  /** The tone of its badge. */
  color: string
  /** The same, behind a text. */
  tint: string
  meaning: string
}[] = [
  {
    risk: "HIGH",
    label: "High",
    color: "bg-red-500",
    tint: "bg-red-500/8",
    meaning: "Can expose data or give control of the application. Fix it first.",
  },
  {
    risk: "MEDIUM",
    label: "Medium",
    color: "bg-orange-500",
    tint: "bg-orange-500/8",
    meaning: "Weakens a protection, or helps a larger attack.",
  },
  {
    risk: "LOW",
    label: "Low",
    color: "bg-yellow-500",
    tint: "bg-yellow-500/10",
    meaning: "Little effect on its own. Worth fixing, but not first.",
  },
  {
    risk: "INFORMATIONAL",
    label: "Informational",
    color: "bg-sky-500",
    tint: "bg-sky-500/8",
    meaning: "Not a weakness: something useful to know about the target.",
  },
  {
    risk: null,
    label: "Not rated",
    color: "bg-muted-foreground/40",
    tint: "bg-muted-foreground/8",
    meaning: "The official documentation gives no rating.",
  },
]

export const riskLevel = (risk: ZapRisk | null) =>
  RISK_LEVELS.find((level) => level.risk === risk) ?? RISK_LEVELS[4]

/** Of a rule or an add-on, as ZAP names it. */
export const MATURITIES: Record<string, string> = {
  release: "The most stable level of ZAP.",
  beta: "Usable, and still being improved.",
  alpha: "At an early stage: expect more wrong results.",
}
