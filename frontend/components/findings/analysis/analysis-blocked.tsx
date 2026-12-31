import Link from "next/link"
import { CircleAlert } from "lucide-react"

import { CATEGORIES } from "@/components/findings/analysis/analysis-meta"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import type { AnalysisBlocker } from "@/lib/api/models"
import { useSession } from "@/lib/auth/session"
import { AI_PAGE, tabHref } from "@/lib/navigation"

const BLOCKERS: Record<
  AnalysisBlocker,
  { title: string; description: string; tab?: string; action?: string }
> = {
  NOT_SUPPORTED: {
    title: "The agent does not support this kind of finding",
    description: `It knows: ${Object.values(CATEGORIES).join(", ")}. Read the evidence, then decide yourself.`,
  },
  NO_MODEL: {
    title: "No model is ready to analyse",
    description: "The Reasoning profile of the AI settings needs a model that works.",
    tab: "profiles",
    action: "Choose a model",
  },
  AI_DISABLED: {
    title: "AI calls are stopped",
    description: "An administrator stopped them for the whole platform.",
    tab: "policy",
    action: "Open the AI policy",
  },
  BUDGET_EXCEEDED: {
    title: "The AI budget is used up",
    description: "The limit of the day or of the month is reached. Analyses can start again after it, or once the budget is raised.",
    tab: "policy",
    action: "Open the AI policy",
  },
  UNAVAILABLE: {
    title: "The agent is not open on this server",
    description: "It is not allowed to run in this environment yet.",
  },
}

/** What to do before an analysis can start, for who can do it. */
export function AnalysisBlocked({ blocker }: { blocker: AnalysisBlocker }) {
  const { can } = useSession()
  const { title, description, tab, action } = BLOCKERS[blocker]
  const allowed = can("ai-settings:manage")
  return (
    <Alert>
      <CircleAlert />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {description}{" "}
        {tab ? (
          allowed ? (
            <Link href={tabHref(AI_PAGE, tab)}>{action}</Link>
          ) : (
            "Ask an administrator."
          )
        ) : null}
      </AlertDescription>
    </Alert>
  )
}
