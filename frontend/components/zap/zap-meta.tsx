import {
  Braces,
  Bug,
  Eye,
  FileCode2,
  Globe,
  KeyRound,
  MousePointerClick,
  Sparkles,
  Spline,
  Waypoints,
  type LucideIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import type { ZapCapabilityName, ZapStatusCode } from "@/lib/api/models"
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

/** In the order of a test: find the pages, sign in, look, then attack. */
export const CAPABILITIES: Record<
  ZapCapabilityName,
  { label: string; icon: LucideIcon; description: string }
> = {
  TRADITIONAL_SPIDER: {
    label: "Spider",
    icon: Spline,
    description: "Follows the links of HTML pages.",
  },
  AJAX_SPIDER: {
    label: "Ajax spider",
    icon: MousePointerClick,
    description: "Clicks through the application in a real browser.",
  },
  CLIENT_SPIDER: {
    label: "Client spider",
    icon: Waypoints,
    description: "Explores what JavaScript builds in the page.",
  },
  PASSIVE_SCAN: {
    label: "Passive scan",
    icon: Eye,
    description: "Reads the answers without sending an attack.",
  },
  ACTIVE_SCAN: {
    label: "Active scan",
    icon: Bug,
    description: "Sends attacks to confirm weaknesses.",
  },
  AUTHENTICATION: {
    label: "Authentication",
    icon: KeyRound,
    description: "Signs in, to test what is behind the login.",
  },
  AI_AUTHENTICATION: {
    label: "AI sign-in",
    icon: Sparkles,
    description: "Lets a model find how to sign in, when nothing else does.",
  },
  OPENAPI_IMPORT: {
    label: "OpenAPI import",
    icon: FileCode2,
    description: "Learns a REST API from its description.",
  },
  GRAPHQL_IMPORT: {
    label: "GraphQL import",
    icon: Braces,
    description: "Learns a GraphQL API from its schema.",
  },
  SOAP_IMPORT: {
    label: "SOAP import",
    icon: Globe,
    description: "Learns a SOAP service from its WSDL.",
  },
}
