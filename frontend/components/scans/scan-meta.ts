import {
  Braces,
  Bug,
  Gauge,
  Globe,
  Inbox,
  KeyRound,
  Link2,
  MonitorPlay,
  MousePointerClick,
  Rabbit,
  ScanEye,
  ScanSearch,
  Settings2,
  ShieldCheck,
  Sparkles,
  Swords,
  type LucideIcon,
} from "lucide-react"

import type {
  ApiFormat,
  ApiOperationLeftOut,
  Scan,
  ScanError,
  ScanItem,
  ScanPreset,
  ScanResourceSource,
  ScanStatus,
  ScanStep,
  ScanType,
  ScanWarning,
  ZapCapabilityName,
} from "@/lib/api/models"

/* What the words of the API mean, and what to do about them. */

interface Meaning {
  label: string
  icon: LucideIcon
  hint: string
}

export const TYPES: Record<ScanType, Meaning> = {
  DISCOVERY: {
    label: "Discovery",
    icon: ScanSearch,
    hint: "Finds the pages of the application. Reports no alert.",
  },
  BASELINE: {
    label: "Baseline",
    icon: ScanEye,
    hint: "Finds the pages, then analyses the answers. Attacks nothing.",
  },
  ACTIVE: {
    label: "Active",
    icon: Swords,
    hint: "Finds the pages, then attacks them with the rules of a policy. No passive analysis.",
  },
  FULL: {
    label: "Full",
    icon: Bug,
    hint: "Baseline first, then the attack. The most complete, and the longest.",
  },
}
export const TYPE_VALUES = Object.keys(TYPES) as ScanType[]

export const PRESETS: Record<ScanPreset, Meaning> = {
  FAST: {
    label: "Fast",
    icon: Rabbit,
    hint: "A first look in a few minutes. Follows links, without a browser.",
  },
  BALANCED: {
    label: "Balanced",
    icon: Gauge,
    hint: "Links and a real browser. Right for most applications.",
  },
  CUSTOM: {
    label: "Custom",
    icon: Settings2,
    hint: "Starts from Balanced. You decide the limits of each step.",
  },
}
export const PRESET_VALUES = Object.keys(PRESETS) as ScanPreset[]

interface StepMeaning {
  label: string
  icon: LucideIcon
  /** While it runs. */
  doing: string
  hint: string
}

/** In the order ZAP goes through them. */
export const STEPS: Record<ScanStep, StepMeaning> = {
  PREPARING: {
    label: "Prepare",
    icon: ShieldCheck,
    doing: "Preparing ZAP",
    hint: "Gives ZAP the scope and the safeguards, then checks that the application answers.",
  },
  SIGNING_IN: {
    label: "Sign in",
    icon: KeyRound,
    doing: "Signing in",
    hint: "ZAP signs in with the profile, then the proof page must show the expected account.",
  },
  CLIENT_SPIDER: {
    label: "Use a browser",
    icon: MonitorPlay,
    doing: "Exploring with a browser",
    hint: "The client spider opens the pages in a real browser, to find what JavaScript adds.",
  },
  AJAX_SPIDER: {
    label: "Click through",
    icon: MousePointerClick,
    doing: "Clicking through the pages",
    hint: "The AJAX spider clicks on what each page shows, in a real browser of its own.",
  },
  API_IMPORT: {
    label: "Call the API",
    icon: Braces,
    doing: "Calling the API",
    hint: "ZAP calls the operations of the API that are inside the scope.",
  },
  TRADITIONAL_SPIDER: {
    label: "Follow links",
    icon: Link2,
    doing: "Following the links",
    hint: "The traditional spider reads the HTML and follows its links.",
  },
  PASSIVE_SCAN: {
    label: "Analyse",
    icon: ScanEye,
    doing: "Analysing the answers",
    hint: "The passive rules read the answers already received. They send nothing.",
  },
  ACTIVE_SCAN: {
    label: "Attack",
    icon: Swords,
    doing: "Attacking the application",
    hint: "The rules of the policy send their attacks to the pages that were found.",
  },
  COLLECTING: {
    label: "Collect",
    icon: Inbox,
    doing: "Collecting the results",
    hint: "Copies the pages and the alerts from ZAP to Vunlera, with their secrets masked.",
  },
  CLEANING: {
    label: "Clean up",
    icon: Sparkles,
    doing: "Cleaning up ZAP",
    hint: "Puts the settings of ZAP back as they were.",
  },
}
const STEP_VALUES = Object.keys(STEPS) as ScanStep[]

/**
 * The steps that a scan goes through. A draft of the wizard and a scan that runs
 * say it the same way.
 */
export const stepsOf = (plan: {
  /** Whether it signs in, and with what. */
  authentication: unknown
  traditionalSpider: { enabled: boolean }
  clientSpider: { enabled: boolean } | null
  ajaxSpider: { enabled: boolean } | null
  /** Whether an API is described, and which one. */
  apiImport: unknown
  passiveScan: object | null
  activeScan: object | null
}): ScanStep[] =>
  STEP_VALUES.filter((step) => {
    if (step === "SIGNING_IN") return !!plan.authentication
    if (step === "TRADITIONAL_SPIDER") return plan.traditionalSpider.enabled
    if (step === "CLIENT_SPIDER") return !!plan.clientSpider?.enabled
    if (step === "AJAX_SPIDER") return !!plan.ajaxSpider?.enabled
    if (step === "API_IMPORT") return !!plan.apiImport
    if (step === "PASSIVE_SCAN") return !!plan.passiveScan
    if (step === "ACTIVE_SCAN") return !!plan.activeScan
    return true
  })

export const SOURCES: Record<ScanResourceSource, { label: string; icon: LucideIcon }> =
  {
    TRADITIONAL_SPIDER: { label: "Links", icon: Link2 },
    CLIENT_SPIDER: { label: "Browser", icon: Globe },
    AJAX_SPIDER: { label: "Clicks", icon: MousePointerClick },
    API_IMPORT: { label: "API", icon: Braces },
  }

export const API_FORMATS: Record<
  ApiFormat,
  { label: string; engine: ZapCapabilityName; example: string }
> = {
  OPENAPI: {
    label: "OpenAPI",
    engine: "OPENAPI_IMPORT",
    example: "https://shop.example.com/openapi.json",
  },
  GRAPHQL: {
    label: "GraphQL",
    engine: "GRAPHQL_IMPORT",
    example: "https://shop.example.com/graphql",
  },
  SOAP: {
    label: "SOAP",
    engine: "SOAP_IMPORT",
    example: "https://shop.example.com/orders?wsdl",
  },
}

/** Why a scan does not call an operation of an API. */
export const LEFT_OUT: Record<ApiOperationLeftOut, string> = {
  OUT_OF_SCOPE: "Out of scope",
  WRITES: "Changes data",
  SIGNS_OUT: "Signs out",
  UNREADABLE: "Cannot be read",
  TOO_MANY: "Too many",
}

interface Explanation {
  title: string
  advice: string
}

/** Why a scan did not go to its end. */
export const ERRORS: Record<ScanError, Explanation> = {
  CONFIGURATION_ALTERED: {
    title: "The configuration is no longer the one that was validated",
    advice: "Nothing was sent. Prepare a new scan from this one.",
  },
  NOT_ALLOWED: {
    title: "Vunlera could not confirm that this scan was allowed",
    advice:
      "ZAP, the policy, the profile, the scope or the testing period changed since it was validated. Prepare a new scan from this one: it says what to fix.",
  },
  ZAP_BUSY: {
    title: "ZAP was busy with something else",
    advice: "Prepare a new scan once ZAP is free.",
  },
  ZAP_IN_USE: {
    title: "ZAP holds the work of someone else",
    advice:
      "A scan would erase it, so nothing was touched. Remove the other context in ZAP, then prepare a new scan.",
  },
  ZAP_NOT_CLEAN: {
    title: "ZAP still holds the settings of a former scan",
    advice: "An administrator can restart ZAP, then a new scan can run.",
  },
  TARGET_UNREACHABLE: {
    title: "The application did not answer",
    advice: "Check that it is running, and that the ZAP machine can reach its address.",
  },
  POLICY_CHANGED: {
    title: "The policy is no longer the one that was validated",
    advice:
      "Nothing was attacked. An administrator synchronizes the policies, then prepare a new scan.",
  },
  POLICY_NOT_WRITTEN: {
    title: "ZAP did not take the rules of this scan",
    advice:
      "Nothing was attacked, because a rule could have been stronger than asked. Try again, then tell an administrator.",
  },
  SIGN_IN_FAILED: {
    title: "ZAP could not sign in",
    advice: "Nothing was explored. Test the profile on the target, then scan again.",
  },
  SESSION_LOST: {
    title: "The session was lost, and ZAP could not sign in again",
    advice:
      "What was found before is kept. The attack may have locked the account, or ended its session.",
  },
  AUTHORIZATION_EXPIRED: {
    title: "The testing period ended during the scan",
    advice:
      "What was found before is kept. Extend the period on the project to scan again.",
  },
  BROWSER_UNAVAILABLE: {
    title: "ZAP could not open its browser",
    advice:
      "An administrator checks that Firefox is installed next to ZAP. The Fast preset needs no browser.",
  },
  API_IMPORT_FAILED: {
    title: "ZAP could not call the API",
    advice: "Correct this, then prepare a new scan from this one.",
  },
  OUT_OF_SCOPE: {
    title: "The scan was stopped at the edge of the scope",
    advice:
      "A request left the approved scope, or was about to. Check its addresses on the target, and where the API redirects.",
  },
  ANALYSIS_UNFINISHED: {
    title: "The analysis did not finish in time",
    advice:
      "Some answers were not analysed. Give the analysis more time, or explore less.",
  },
  STOP_NOT_CONFIRMED: {
    title: "ZAP did not confirm that it stopped",
    advice: "It may still send requests. An administrator should check ZAP now.",
  },
  ZAP_ERROR: {
    title: "ZAP refused or failed an operation",
    advice: "Check its connection on the ZAP page, then prepare a new scan.",
  },
  WORKER_LOST: {
    title: "The scan worker stopped answering",
    advice:
      "Vunlera no longer knows what happened. An administrator checks that the worker runs, and that ZAP is idle.",
  },
  INTERNAL_ERROR: {
    title: "Something failed inside Vunlera",
    advice:
      "Try a new scan. If it fails again, tell an administrator when it happened.",
  },
}

/** What a scan left out, although it went to its end. */
export const WARNINGS: Record<ScanWarning, Explanation> = {
  TRADITIONAL_SPIDER_TIME_LIMIT: {
    title: "Links were left to follow",
    advice: "The traditional spider reached its time limit.",
  },
  CLIENT_SPIDER_TIME_LIMIT: {
    title: "The browser had more to explore",
    advice: "The client spider reached its time limit.",
  },
  AJAX_SPIDER_TIME_LIMIT: {
    title: "There was more to click",
    advice: "The AJAX spider reached its time limit.",
  },
  API_PARTLY_IMPORTED: {
    title: "A part of the API was not called",
    advice: "ZAP refused some of its operations.",
  },
  ACTIVE_SCAN_TIME_LIMIT: {
    title: "The attack had more to try",
    advice: "It reached its time limit.",
  },
  ACTIVE_RULES_SKIPPED: {
    title: "ZAP gave up some rules",
    advice:
      "They took too long, found enough already, or do not suit this application. It may still have what they look for.",
  },
  NOTHING_ATTACKED: {
    title: "The attack sent nothing",
    advice:
      "No page that was found had something to attack. Explore further, or attack more places.",
  },
  SIGNED_IN_AGAIN: {
    title: "ZAP had to sign in again",
    advice:
      "The session ended during the scan. Some pages may have been seen signed out.",
  },
  OUT_OF_SCOPE_IGNORED: {
    title: "Some findings were left out",
    advice: "They were about addresses outside the approved scope.",
  },
  EXCLUDED_PATH_REACHED: {
    title: "An excluded path was requested",
    advice: "ZAP loaded a page that the scope excludes. Its results are not kept.",
  },
  RESULTS_TRUNCATED: {
    title: "There was too much to keep",
    advice: "Only the first pages and alerts were kept.",
  },
  RESULTS_NOT_COLLECTED: {
    title: "The results could not be read from ZAP",
    advice: "They are missing here, or only partly there.",
  },
  ZAP_NOT_CLEANED: {
    title: "ZAP was not put back as it was",
    advice:
      "The next scan cleans it first. If it cannot, an administrator restarts ZAP.",
  },
}

/** Whether what is shown may be incomplete, and must say so. */
export const isPartial = ({ summary }: Pick<ScanItem, "summary">): boolean =>
  !!summary?.partial

/** The value of a `ScanStatusBadge`. */
export const statusOf = (
  scan: Pick<ScanItem, "status" | "summary">,
): ScanStatus | "PARTIAL" =>
  scan.status === "COMPLETED" && isPartial(scan) ? "PARTIAL" : scan.status

/** Its preset, or that it ran in another ZAP. */
export const originOf = ({
  preset,
  importedAt,
}: Pick<ScanItem, "preset" | "importedAt">): string =>
  importedAt ? "Imported" : PRESETS[preset].label

/** The words of ZAP that say too little on their own. */
const SKIPPED: Record<string, string> = {
  "no Active Scan OAST service is selected":
    "Need a public callback service, that an administrator can choose",
  "reached max alerts per rule": "Found enough already",
  "no scripts enabled": "Have no script to run",
}
const NAMED = 3

/** Why ZAP gave up some rules, when the scan recorded it. */
export const skippedAdvice = (rules: Scan["attackRules"]): string | undefined => {
  const byReason = new Map<string, Set<string>>()
  for (const { name, state, reason } of rules ?? []) {
    if (state !== "SKIPPED" || !reason) continue
    const said = reason.replace(/^skipped,?\s*/i, "").replace(/\.$/, "")
    // Each origin of the scope has its own line for the same rule.
    byReason.set(said, (byReason.get(said) ?? new Set()).add(name))
  }
  if (byReason.size === 0) return undefined
  const lines = [...byReason].map(([said, names]) => {
    const more = names.size - NAMED
    const why = SKIPPED[said] ?? (said ? sentence(said) : "Without a reason")
    return `${why}: ${[...names].slice(0, NAMED).join(", ")}${more > 0 ? ` and ${more} more` : ""}.`
  })
  return `${lines.join(" ")} The application may still have what they look for.`
}

const sentence = (text: string) => text[0].toUpperCase() + text.slice(1)

/** The API that a scan calls, in one line. */
export const apiText = (api: Scan["apiImport"]): string => {
  if (!api) return "None"
  const source = api.address ? "at an address" : "from a file"
  return `${API_FORMATS[api.format].label}, ${source}, ${api.allowWrites ? "writes included" : "reads only"}`
}

/** What the agent does once the scan is over. */
export const analysisText = (asked: Scan["autoAnalysis"]): string => {
  if (!asked) return "Off"
  const most = asked.maxFindings
  return most === null ? "All findings" : `At most ${most} ${most === 1 ? "finding" : "findings"}`
}

/** Over, whatever the outcome. */
export const hasEnded = ({ status }: Pick<ScanItem, "status">): boolean =>
  ["COMPLETED", "FAILED", "CANCELLED", "TIMEOUT"].includes(status)

type Path = Pick<ScanItem, "projectId" | "targetId" | "id">

export const scanHref = ({ projectId, targetId, id }: Path) =>
  `/projects/${projectId}/targets/${targetId}/scans/${id}`

/** An empty wizard, or one that starts from what is known. */
export const newScanHref = (
  start: {
    projectId?: string
    targetId?: string
    /** The scan to copy. */
    from?: string
  } = {},
) => {
  const query = new URLSearchParams(
    Object.entries({
      project: start.projectId,
      target: start.targetId,
      from: start.from,
    }).flatMap(([name, value]) => (value ? [[name, value]] : [])),
  ).toString()
  return `/scans/new${query && `?${query}`}`
}

/** "42 s", "3 min 05 s", "1 h 12 min" */
export function formatDuration(seconds: number): string {
  const pad = (value: number) => String(value).padStart(2, "0")
  const [hours, minutes] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60]
  if (hours > 0) return `${hours} h ${pad(minutes)} min`
  if (minutes > 0) return `${minutes} min ${pad(Math.floor(seconds % 60))} s`
  return `${Math.floor(seconds)} s`
}
