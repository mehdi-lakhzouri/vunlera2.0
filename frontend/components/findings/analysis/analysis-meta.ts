import type {
  Analysis,
  AnalysisCategory,
  AnalysisLimitation,
  AnalysisProposal,
  AnalysisReading,
  AnalysisSource,
  AnalysisTermination,
} from "@/lib/api/models"
import { humanize } from "@/lib/utils"

/* What the words of the API mean, for somebody who has to decide. */

export const CATEGORIES: Record<AnalysisCategory, string> = {
  SECURITY_HEADERS: "Security headers",
  COOKIES: "Cookies",
  INFORMATION_DISCLOSURE: "Information disclosure",
  MIXED_CONTENT: "Mixed content",
  CORS: "Cross-origin access (CORS)",
  SQL_INJECTION: "SQL injection",
  CROSS_SITE_SCRIPTING: "Cross-site scripting (XSS)",
  BROKEN_ACCESS_CONTROL: "Broken access control",
  SERVER_SIDE_REQUEST_FORGERY: "Server-side request forgery (SSRF)",
}

const TERMINATIONS: Record<AnalysisTermination, string> = {
  CONCLUDED: "It read enough to conclude.",
  ESCALATED: "It asks a person to decide.",
  UNSUPPORTED_CATEGORY: "It does not support this kind of finding. No model was asked.",
  INVALID_DECISIONS: "The checks refused its answers too many times, so it does not conclude.",
  ITERATION_LIMIT: "It reached its limit of steps before it could conclude.",
  MODEL_CALL_LIMIT: "It reached its limit of requests to the model before it could conclude.",
  TOOL_CALL_LIMIT: "It reached its limit of readings before it could conclude.",
  TOKEN_LIMIT: "It reached its limit of tokens before it could conclude.",
  TIME_LIMIT: "It ran out of time before it could conclude.",
}

export const whyItStopped = ({ termination, proposedVerdict }: AnalysisProposal): string =>
  termination === "CONCLUDED" && proposedVerdict === "INCONCLUSIVE"
    ? "What was kept does not settle it."
    : TERMINATIONS[termination]

export const LIMITATIONS: Record<AnalysisLimitation, string> = {
  NO_STORED_EXCHANGE: "No request and no answer were kept for this finding.",
  MORE_ALERTS: "This finding has more alerts than the agent reads.",
  SOURCE_UNAVAILABLE: "Something could not be read.",
  ALTERED_EVIDENCE:
    "A stored answer is not the one that was collected. The agent did not use it.",
  CONTEXT_TOO_SMALL:
    "The model decided without a part of what was read: its context is too small.",
  QUOTE_IN_ANSWER:
    "The stored answer still holds what ZAP quoted. Check it before you call this false.",
  NOTHING_QUOTED:
    "ZAP compared answers or measured a time. Nothing that was kept can show it again.",
  UNSEEN_DETAIL: "The text names a detail that is not in what the agent read.",
}

export const SOURCES: Record<AnalysisSource, string> = {
  EVIDENCE: "Alerts",
  EXCHANGE: "Request and answer",
  OCCURRENCES: "Where it was seen",
  RULE: "ZAP rule",
  KNOWLEDGE: "Public guidance",
  HISTORY: "Earlier decisions",
}

export const readingText = ({ failed, found, total }: AnalysisReading): string => {
  if (failed) return "Could not be read"
  return found === 0 ? "Nothing there" : `${found} of ${total}`
}

/** What to do about it. The codes of the model start with LLM_. */
const ERRORS: Record<string, string> = {
  NOT_QUEUED: "No worker could be asked. Try again in a moment.",
  WORKER_LOST: "Its worker stopped several times.",
  WORKFLOW_CHANGED: "The agent was updated in the meantime. Start a new analysis.",
  LLM_NOT_CONFIGURED: "No model is ready. An administrator chooses one in the AI settings.",
  LLM_AUTHENTICATION: "The AI provider refuses its key. An administrator has to check it.",
  LLM_MODEL_NOT_FOUND: "The provider does not know this model. An administrator has to check it.",
  LLM_UNAVAILABLE: "The model cannot be reached. If it is a local one, check that it runs.",
  LLM_TIMEOUT: "The model did not answer in time. Try again.",
  LLM_RATE_LIMITED: "The provider asks to slow down. Try again in a few minutes.",
  LLM_CONTEXT_TOO_LONG: "The context of the model is too small for this analysis.",
  LLM_TOO_MANY_TOKENS: "The AI policy does not allow a request of this size.",
  LLM_BUDGET_EXCEEDED: "The AI budget is used up.",
  LLM_AI_DISABLED: "AI calls were stopped by an administrator.",
}

/** Why a run that ended proposes nothing. */
export function whyNothing({ status, errorCode }: Analysis): {
  title: string
  description: string
} {
  if (status === "CANCELLED") {
    return { title: "Stopped", description: "Nothing it did was kept." }
  }
  if (status === "TIMEOUT") {
    return { title: "Out of time", description: "It ended before it could propose anything." }
  }
  if (status === "FAILED") {
    const code = errorCode ?? "INTERNAL"
    return {
      title: "The analysis failed",
      description: ERRORS[code] ?? `Reason: ${humanize(code)}. Try again later.`,
    }
  }
  return {
    title: "Nothing was kept",
    description: "The finding or its evidence changed while it was read. Start a new analysis.",
  }
}

/** Once for each analysis, when there is something to decide about. */
export const canBeReviewed = ({ status, analysis }: Analysis): boolean =>
  !!analysis &&
  analysis.reviewStatus !== "REVIEWED" &&
  (["WAITING_FOR_REVIEW", "COMPLETED", "TIMEOUT"] as Analysis["status"][]).includes(status)
