"use client"

import Link from "next/link"
import {
  CalendarRange,
  CircleCheck,
  CircleDashed,
  Info,
  KeyRound,
  ListChecks,
  Radar,
  Settings2,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react"

import { profilesHref, targetHref } from "@/components/targets/use-target-actions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { errorMessage } from "@/lib/api/errors"
import type { Project, ScanPreview, Target } from "@/lib/api/models"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import { attacks } from "@/lib/scan-settings"
import type { ScanValues } from "@/lib/scan-values"
import { cn, formatDate } from "@/lib/utils"

/** One condition of a scan. The API and the worker check them all again. */
export interface Check {
  id: "scope" | "engagement" | "zap" | "policy" | "signIn" | "settings"
  label: string
  icon: LucideIcon
  detail: string
  /** Undefined: not known yet. */
  met: boolean | undefined
  /** Where to fix it. */
  href?: string
}

/** What the API says of the scan being written, in the words of the page. */
export function checksOf({
  values,
  project,
  target,
  preview,
}: {
  values: Pick<ScanValues, "type" | "access">
  project: Project | undefined
  target: Target | undefined
  preview: { data: ScanPreview | undefined; error: unknown }
}): Check[] {
  const problems = (fields: (field: string) => boolean) =>
    preview.data?.issues
      .filter(({ field }) => fields(field))
      .map(({ message }) => message)
  const isOfPolicy = (field: string) =>
    field === "policyId" || field.startsWith("customization.activeScan.rules")
  const known = ["scope", "engagement", "zap", "authProfileId"]
  const zap = problems((field) => field === "zap")
  const policy = problems(isOfPolicy)
  const signIn = problems((field) => field === "authProfileId")
  const others = problems((field) => !known.includes(field) && !isOfPolicy(field))
  const { activePolicy, authentication } = preview.data?.configuration ?? {}
  const { engagementStartsAt: start, engagementEndsAt: end } = project ?? {}

  return [
    {
      id: "scope",
      label: "Approved scope",
      icon: ShieldCheck,
      detail: !target
        ? "Choose a target"
        : target.scopeStatus === "APPROVED"
          ? `Revision ${target.scopeRevision}`
          : "Waiting for the approval of the owner or an administrator",
      met: target && target.scopeStatus === "APPROVED",
      href: target && targetHref(target),
    },
    {
      id: "engagement",
      label: "Testing period",
      icon: CalendarRange,
      detail: !project
        ? "Choose a project"
        : start && end
          ? `${formatDate(start)} to ${formatDate(end)}`
          : "The project has no dates",
      met: project && project.engagementStatus === "OPEN",
      href: project && `/projects/${project.id}`,
    },
    {
      id: "zap",
      label: "ZAP",
      icon: Radar,
      detail: zap
        ? (zap[0] ??
          // The API reads what the last check stored: it does not call ZAP here.
          `Connected at the last check, version ${preview.data?.configuration.zapVersion ?? "unknown"}`)
        : preview.error
          ? errorMessage(preview.error)
          : target
            ? "Checked once every choice is made"
            : "Checked once a target is chosen",
      met: zap && zap.length === 0,
      href: "/zap",
    },
    ...(attacks(values.type)
      ? [
          {
            id: "policy" as const,
            label: "Attack policy",
            icon: ListChecks,
            detail: policy?.length
              ? policy.join(" ")
              : (activePolicy?.name ?? "Checked once a policy is chosen"),
            met: policy && policy.length === 0,
            href: tabHref(ZAP_PAGE, "policies"),
          },
        ]
      : []),
    ...(values.access === "SIGNED_IN"
      ? [
          {
            id: "signIn" as const,
            label: "Sign-in",
            icon: KeyRound,
            detail: signIn?.length
              ? signIn.join(" ")
              : (authentication?.name ?? "Checked once a profile is chosen"),
            met: signIn && signIn.length === 0,
            href: target && profilesHref(target),
          },
        ]
      : []),
    ...(others?.length
      ? [
          {
            id: "settings" as const,
            label: "Settings",
            icon: Settings2,
            detail: others.join(" "),
            met: false,
          },
        ]
      : []),
  ]
}

export const allMet = (checks: readonly Check[]) => checks.every(({ met }) => met)

/** The conditions, one after the other. */
export const CheckList = ({ checks }: { checks: readonly Check[] }) => (
  <ItemGroup className="gap-2">
    {checks.map(({ id, label, icon: Icon, detail, met }) => (
      <Item
        key={id}
        size="xs"
        variant={met === false ? "outline" : "muted"}
        role="listitem"
        className={cn(met === false && "border-dashed border-yellow-600/50")}
      >
        <ItemMedia variant="icon">
          <Icon className="text-muted-foreground" />
        </ItemMedia>
        <ItemContent className="min-w-0">
          <ItemTitle>{label}</ItemTitle>
          <ItemDescription className="line-clamp-none text-xs wrap-anywhere">
            {detail}
          </ItemDescription>
        </ItemContent>
        <Mark met={met} />
      </Item>
    ))}
  </ItemGroup>
)

function Mark({ met }: { met: boolean | undefined }) {
  if (met) {
    return (
      <CircleCheck
        aria-label="Ready"
        className="size-4 text-green-600 dark:text-green-500"
      />
    )
  }
  if (met === false) {
    return (
      <TriangleAlert
        aria-label="Missing"
        className="size-4 text-yellow-600 dark:text-yellow-500"
      />
    )
  }
  return (
    <CircleDashed aria-label="Not known" className="size-4 text-muted-foreground" />
  )
}

/** What prevents a scan, and where to go. Nothing when all is ready. */
export function MissingAlert({ checks }: { checks: readonly Check[] }) {
  const missing = checks.filter(({ met }) => met === false)
  if (missing.length === 0) return null
  return (
    <Alert className="border-yellow-500/40 bg-yellow-500/10">
      <TriangleAlert />
      <AlertTitle>This scan cannot start yet</AlertTitle>
      <AlertDescription>
        <p>You can save it as a draft. It needs this first:</p>
        <ul className="mt-2 flex flex-col gap-1.5">
          {missing.map(({ id, label, detail, href }) => (
            <li key={id}>
              <span className="font-medium text-foreground">{label}.</span> {detail}
              {href ? (
                <>
                  {" · "}
                  <Link
                    href={href}
                    className="rounded-sm text-foreground underline underline-offset-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
                  >
                    See it
                  </Link>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}

const NOTICES: Record<string, string> = {
  clientSpider: "Client spider",
  ajaxSpider: "AJAX spider",
  authProfileId: "Sign-in",
  "apiImport.allowWrites": "API",
  "apiImport.format": "API",
  "apiImport.address": "API",
  activeRules: "Rules of the attack",
}

/** What the API adds to the choices. It prevents nothing. */
export function NoticesAlert({ notices }: { notices: ScanPreview["notices"] }) {
  if (notices.length === 0) return null
  return (
    <Alert>
      <Info />
      <AlertTitle>Good to know</AlertTitle>
      <AlertDescription>
        <ul className="flex flex-col gap-1.5">
          {notices.map(({ field, message }) => (
            <li key={field}>
              <span className="font-medium text-foreground">
                {NOTICES[field] ?? "Settings"}.
              </span>{" "}
              {message}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}
