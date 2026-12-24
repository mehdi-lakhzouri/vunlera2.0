"use client"

import Link from "next/link"
import { ShieldAlert } from "lucide-react"

import { BLOCKERS, METHODS } from "@/components/auth-profiles/auth-meta"
import { InfoTip } from "@/components/shared/info-tip"
import { targetHref } from "@/components/targets/use-target-actions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useAuthCapabilities } from "@/lib/api/auth-profiles"
import type {
  AuthBlocker,
  AuthCapabilities,
  AuthMethod,
  AuthProfile,
  EngagementStatus,
  Project,
  Target,
} from "@/lib/api/models"
import { METHOD_VALUES } from "@/lib/auth-profile-values"
import { useSession } from "@/lib/auth/session"
import { cn } from "@/lib/utils"

interface Obstacle {
  title: string
  fix: React.ReactNode
}

const PERIOD: Record<Exclude<EngagementStatus, "OPEN">, Obstacle> = {
  NOT_SET: {
    title: "The project has no testing period",
    fix: "Its owner or an administrator sets the dates on the project.",
  },
  UPCOMING: {
    title: "The testing period has not started",
    fix: "Profiles can be written meanwhile.",
  },
  CLOSED: {
    title: "The testing period is over",
    fix: "Its owner or an administrator can extend it on the project.",
  },
}

export interface Readiness {
  capabilities: AuthCapabilities | undefined
  /** What prevents every test of this target. */
  obstacles: Obstacle[]
  /** Why this profile cannot be tested now. Undefined: it can. */
  reasonAgainst: (profile: AuthProfile) => string | undefined
}

/** Whether a test can run now. The API and the worker check it all again. */
export function useReadiness(project: Project, target: Target): Readiness {
  const isAdmin = useSession().can("zap:manage")
  const { data: capabilities } = useAuthCapabilities({
    projectId: target.projectId,
    targetId: target.id,
  })
  const describe = (blocker: AuthBlocker): Obstacle => ({
    title: BLOCKERS[blocker].title,
    fix: isAdmin ? BLOCKERS[blocker].fix : "An administrator takes care of it.",
  })

  const obstacles: Obstacle[] = []
  if (target.scopeStatus !== "APPROVED") {
    obstacles.push({
      title: "The scope is not approved",
      fix: (
        <Link href={targetHref(target)} className="underline underline-offset-2">
          See the scope of the target
        </Link>
      ),
    })
  }
  if (project.engagementStatus !== "OPEN") {
    obstacles.push(PERIOD[project.engagementStatus])
  }
  obstacles.push(...(capabilities?.blockers ?? []).map(describe))

  return {
    capabilities,
    obstacles,
    reasonAgainst: (profile) => {
      if (profile.archivedAt) return "This profile is archived."
      if (!profile.enabled) return "This profile is disabled."
      if (!profile.hasCredentials) return "Add its credentials first."
      if (obstacles.length > 0) return `${obstacles[0].title}.`
      const method = methodIn(capabilities, profile.method)
      if (!method) return "Checking what ZAP can do…"
      return method.available
        ? undefined
        : unavailability(capabilities, profile.method, isAdmin)
    },
  }
}

export const methodIn = (capabilities: AuthCapabilities | undefined, name: AuthMethod) =>
  capabilities?.methods.find(({ method }) => method === name)

/** Why this method cannot be tested: its own reason first, then that of them all. */
export function unavailability(
  capabilities: AuthCapabilities | undefined,
  name: AuthMethod,
  isAdmin: boolean,
): string {
  const method = methodIn(capabilities, name)
  if (method?.missingAddOns.length) {
    return `ZAP lacks these add-ons: ${method.missingAddOns.join(", ")}.`
  }
  const [blocker] = [
    ...(method?.blockers ?? []),
    ...(capabilities?.blockers ?? []),
  ]
  if (!blocker) return "Vunlera could not tell what ZAP can do. Reload the page."
  const { title, fix } = BLOCKERS[blocker]
  return `${title}. ${isAdmin ? fix : "An administrator takes care of it."}`
}

export function ReadinessAlert({ obstacles }: { obstacles: Obstacle[] }) {
  if (obstacles.length === 0) return null
  return (
    <Alert className="border-yellow-500/40 bg-yellow-500/10">
      <ShieldAlert />
      <AlertTitle>No test can run yet</AlertTitle>
      <AlertDescription>
        <p>You can prepare the profiles. A test needs all of this first:</p>
        <ul className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {obstacles.map(({ title, fix }) => (
            <li key={title} className="min-w-0">
              <span className="font-medium text-foreground">{title}</span>
              <span className="block text-xs wrap-anywhere">{fix}</span>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}

/** What this ZAP can do, one method after the other. */
export function MethodStrip({
  capabilities,
}: {
  capabilities: AuthCapabilities | undefined
}) {
  const isAdmin = useSession().can("zap:manage")
  if (!capabilities) return null
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 flex items-center gap-1.5 text-xs text-muted-foreground">
        Methods
        <InfoTip label="About the methods">
          Those that ZAP can test now have a green dot. Testing a target
          anonymously needs no profile at all.
        </InfoTip>
      </span>
      <ul className="contents">
        {METHOD_VALUES.map((name) => {
          const method = methodIn(capabilities, name)
          const { label, icon: Icon, hint } = METHODS[name]
          return (
            <li key={name}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Badge
                    variant="outline"
                    tabIndex={0}
                    className={cn(!method?.available && "text-muted-foreground")}
                  >
                    <Icon aria-hidden="true" />
                    {label}
                    <span
                      aria-hidden="true"
                      className={cn(
                        "size-1.5 rounded-full",
                        method?.available
                          ? "bg-green-500"
                          : "bg-muted-foreground/40",
                      )}
                    />
                    <span className="sr-only">
                      {method?.available ? "available" : "not available"}
                    </span>
                  </Badge>
                </TooltipTrigger>
                <TooltipContent className="max-w-64 text-pretty">
                  {!method || method.available
                    ? hint
                    : unavailability(capabilities, name, isAdmin)}
                </TooltipContent>
              </Tooltip>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
