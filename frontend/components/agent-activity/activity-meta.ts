import {
  BrainCircuit,
  FileText,
  GraduationCap,
  Layers,
  UserRound,
  Workflow,
  Wrench,
  type LucideIcon,
} from "lucide-react"

import { formatTokens } from "@/components/ai/ai-meta"
import { formatDuration } from "@/components/scans/scan-meta"
import type {
  AgentExecution,
  AgentRunStatus,
  AgentSpan,
  AgentSpanKind,
  TraceExportError,
} from "@/lib/api/models"
import { humanize } from "@/lib/utils"

export const RUN_STATUSES = [
  "QUEUED",
  "RUNNING",
  "WAITING_FOR_REVIEW",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
  "TIMEOUT",
] as const satisfies readonly AgentRunStatus[]

export const KINDS: Record<AgentSpanKind, { label: string; icon: LucideIcon }> = {
  STEP: { label: "Step", icon: Workflow },
  SKILL: { label: "Skill", icon: GraduationCap },
  TOOL: { label: "Tool", icon: Wrench },
  DOCUMENT: { label: "Document", icon: FileText },
  CONTEXT: { label: "Context", icon: Layers },
  MODEL: { label: "Model", icon: BrainCircuit },
  REVIEW: { label: "Person", icon: UserRound },
}

/** What to do about an export that did not work. */
export const EXPORT_ERRORS: Record<TraceExportError, string> = {
  UNREACHABLE: "LangSmith cannot be reached from the server.",
  TIMEOUT: "LangSmith did not answer in time.",
  RATE_LIMITED: "LangSmith asks to send less. It is tried again later.",
  UNAVAILABLE: "LangSmith is not available. It is tried again later.",
  KEY_REFUSED: "LangSmith refuses the key. Check the key, its region and its workspace.",
  REJECTED: "LangSmith refuses this trace. It is not sent again.",
  ABANDONED: "It was tried five times. It is not sent again.",
}

const WEB = new Set(["https://smith.langchain.com", "https://eu.smith.langchain.com"])

/** The address comes from another service: only LangSmith is opened. */
export function langsmithUrl(value: string | null): string | null {
  if (!value || !URL.canParse(value)) return null
  const url = new URL(value)
  return WEB.has(url.origin) ? url.href : null
}

export const formatMs = (ms: number): string => {
  if (ms < 1_000) return `${ms} ms`
  return ms < 60_000 ? `${(ms / 1_000).toFixed(1)} s` : formatDuration(ms / 1_000)
}

export const plural = (count: number, word: string) =>
  `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`

const bytes = (value: number) =>
  value < 1_000 ? `${value} B` : `${(value / 1_000).toFixed(1)} kB`

const TITLES: Partial<Record<AgentSpanKind, string>> = {
  CONTEXT: "What the model reads",
}

export const spanTitle = ({ kind, name }: AgentSpan) =>
  TITLES[kind] ??
  (kind === "MODEL" ? `${humanize(name)} model` : kind === "TOOL" ? name : humanize(name.replace(/-/g, "_")))

/** The numbers and codes of an operation, in a few words. Unknown details are left out. */
export function spanFacts({ kind, status, details, calls }: AgentSpan): string[] {
  const facts: string[] = []
  const number = (name: string, tell: (value: number) => string) => {
    const value = details[name]
    if (typeof value === "number") facts.push(tell(value))
  }
  const list = (name: string) => (Array.isArray(details[name]) ? details[name] : [])
  const code = (name: string, label: string) => {
    const value = details[name]
    if (typeof value === "string") facts.push(`${label}: ${humanize(value)}`)
  }

  if (kind === "STEP") {
    code("source", "Reads next")
    code("refused", "Decision refused")
    code("verdict", "Proposal")
    code("termination", "End")
  }
  if (kind === "SKILL" && typeof details.version === "string") {
    facts.push(`Version ${details.version}`)
  }
  if (kind === "TOOL") {
    number("results", (value) => plural(value, "result"))
    number("output_bytes", bytes)
    if (list("sources").length) facts.push(plural(list("sources").length, "public source"))
  }
  if (kind === "DOCUMENT") number("document_bytes", bytes)
  if (kind === "CONTEXT") {
    number("input_tokens", (value) => `${formatTokens(value)} tokens`)
    number("max_tokens", (value) => `room for ${formatTokens(value)}`)
    const left = list("blocks").filter((block) => (block as { kept?: unknown }).kept === false)
    if (left.length) facts.push(`${plural(left.length, "block")} left out`)
  }
  if (kind === "MODEL" && details.local_only === true) facts.push("Local models only")
  if (kind === "MODEL" && calls.length > 1) facts.push(plural(calls.length, "request"))
  if (kind === "REVIEW" && status === "INTERRUPTED") facts.push("Asked")
  if (kind === "REVIEW") {
    number("waited_seconds", (value) => `Answered after ${formatDuration(value)}`)
  }
  return facts
}

/** Why something is missing from an execution. Null: it is whole. */
export function whyIncomplete({
  errorCode,
  droppedSpans,
}: Pick<AgentExecution, "errorCode" | "droppedSpans">): string | null {
  if (errorCode === "WORKER_LOST")
    return "Its worker stopped. What it did in its last step is unknown."
  if (errorCode === "DATABASE_LOST")
    return "The database was lost. What it did in its last step may be missing."
  return droppedSpans > 0
    ? `${plural(droppedSpans, "operation")} could not be recorded.`
    : null
}
