"use client"

import Link from "next/link"
import { ArrowRight, CheckCircle2, CircleDashed, CircleHelp } from "lucide-react"

import { AvailabilityBadge } from "@/components/shared/badges"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { Panel } from "@/components/shared/panel"
import {
  capabilityHref,
  STAGES,
  stageOf,
  TRAFFIC,
} from "@/components/zap/capabilities/capability-meta"
import type { Capability } from "@/components/zap/capabilities/use-capabilities"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { ZapCapabilityName } from "@/lib/api/models"
import { useZapAddOns } from "@/lib/api/zap"
import { useSession } from "@/lib/auth/session"
import { tabHref, ZAP_PAGE } from "@/lib/navigation"
import { cn } from "@/lib/utils"

/* The parts of a capability, for its panel and for its page. */

const rulesOf = (type: string) => `${tabHref(ZAP_PAGE, "rules")}&type=${type}`

/** Where Vunlera already uses it. The scans will bring the others. */
const RELATED: Partial<Record<ZapCapabilityName, { href: string; label: string }[]>> = {
  AUTHENTICATION: [{ href: "/targets", label: "Set up a sign-in in a target" }],
  AI_AUTHENTICATION: [{ href: "/targets", label: "Set up a sign-in in a target" }],
  PASSIVE_SCAN: [{ href: rulesOf("PASSIVE"), label: "What it looks for" }],
  ACTIVE_SCAN: [
    { href: rulesOf("ACTIVE"), label: "What it looks for" },
    { href: tabHref(ZAP_PAGE, "policies"), label: "How hard it attacks" },
  ],
}

export const CapabilityBadges = ({ capability }: { capability: Capability }) => (
  <>
    <AvailabilityBadge value={capability.available ? "AVAILABLE" : "UNAVAILABLE"} />
    <Badge variant="outline">{stageOf(capability.name).label}</Badge>
    {capability.essential ? <Badge variant="secondary">Essential</Badge> : null}
    {capability.notInScans ? <Badge variant="outline">Not in scans yet</Badge> : null}
  </>
)

export const CapabilityHow = ({ capability }: { capability: Capability }) => (
  <Panel title="How it works" description="What ZAP does, in short.">
    <p className="max-w-prose text-sm leading-relaxed text-pretty">{capability.how}</p>
  </Panel>
)

export function CapabilityUse({ capability }: { capability: Capability }) {
  const traffic = TRAFFIC[capability.traffic]
  return (
    <DetailSection title="When to use it">
      <DetailField label="Best for" wide>
        <span className="font-normal">{capability.bestFor}</span>
      </DetailField>
      <DetailField label="Good to know" wide>
        <span className="font-normal">{capability.limit}</span>
      </DetailField>
      <DetailField label="What the target receives" wide>
        {traffic.label}
        <span className="block font-normal text-muted-foreground">{traffic.text}</span>
      </DetailField>
    </DetailSection>
  )
}

/** The versions and what is missing: only an administrator learns them. */
export function CapabilityNeeds({ capability }: { capability: Capability }) {
  const { addOns, available, missingAddOns, browser } = capability
  const canManage = useSession().can("zap:manage")
  const installed = useZapAddOns(canManage).data?.addOns
  // Something is missing, and this person is not told what.
  const known = available || !!missingAddOns

  return (
    <Panel
      title="What it needs"
      description="The add-ons of ZAP that this capability is made of."
    >
      <ul className="divide-y rounded-2xl border">
        {addOns.map((id) => {
          const missing = missingAddOns?.includes(id)
          const Icon = !known ? CircleHelp : missing ? CircleDashed : CheckCircle2
          return (
            <li key={id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <Icon
                aria-hidden
                className={cn(
                  "size-4 shrink-0",
                  known && !missing
                    ? "text-green-600 dark:text-green-500"
                    : "text-muted-foreground",
                )}
              />
              <span className="min-w-0 flex-1 font-mono text-xs break-all">{id}</span>
              {known ? (
                <span className="text-xs text-muted-foreground">
                  {missing
                    ? "Not installed"
                    : (installed?.find((addOn) => addOn.id === id)?.version ??
                      "Installed")}
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">
        {known ? null : "Only an administrator can see which one is missing. "}
        {browser
          ? "It also opens a real browser, on the machine where ZAP runs."
          : "It does not need a browser."}
      </p>
    </Panel>
  )
}

/** Nothing when it can be used. */
export const CapabilityMissing = ({ capability }: { capability: Capability }) =>
  capability.available ? null : (
    <Alert className="border-orange-500/40">
      <CircleDashed />
      <AlertTitle>This ZAP cannot do it yet</AlertTitle>
      <AlertDescription>
        {capability.missingAddOns?.length ? (
          <p>
            Install{" "}
            <code className="font-mono text-foreground">
              {capability.missingAddOns.join(", ")}
            </code>{" "}
            from the{" "}
            <Link href={tabHref(ZAP_PAGE, "add-ons")} className="underline">
              Add-ons tab
            </Link>
            .
          </p>
        ) : (
          <p>An administrator has to install the missing add-ons in ZAP.</p>
        )}
      </AlertDescription>
    </Alert>
  )

/** Its place among the steps, and what else does the same step. */
export function CapabilityPlace({
  capability,
  capabilities,
}: {
  capability: Capability
  capabilities: Capability[]
}) {
  const { step } = stageOf(capability.name)
  const others = capabilities.filter(
    ({ name, stage }) => stage === capability.stage && name !== capability.name,
  )
  return (
    <Panel
      title="In a test"
      description={`Step ${step} of ${STAGES.length}: ${STAGES[step - 1].text}`}
    >
      <ol className="flex flex-col gap-1">
        {STAGES.map(({ id, label }, index) => {
          const current = index + 1 === step
          return (
            <li
              key={id}
              aria-current={current ? "step" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm",
                current ? "bg-primary/10 font-medium" : "text-muted-foreground",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "flex size-6 items-center justify-center rounded-full border text-xs tabular-nums",
                  current && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {index + 1}
              </span>
              {label}
            </li>
          )
        })}
      </ol>
      {others.length > 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">
          The same step can also be done by{" "}
          {others.map(({ name, label }, index) => (
            <span key={name}>
              {index === 0 ? null : index === others.length - 1 ? " or " : ", "}
              <Link
                href={capabilityHref(name)}
                className="rounded-sm text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
              >
                {label}
              </Link>
            </span>
          ))}
          .
        </p>
      ) : null}
    </Panel>
  )
}

export function CapabilityRelated({ name }: { name: ZapCapabilityName }) {
  const related = RELATED[name]
  if (!related) return null
  return (
    <Panel title="In Vunlera" description="Where you already find it.">
      <div className="flex flex-col items-start gap-1">
        {related.map(({ href, label }) => (
          <Button key={href} variant="ghost" size="sm" asChild className="-ml-2">
            <Link href={href}>
              {label} <ArrowRight data-icon="inline-end" />
            </Link>
          </Button>
        ))}
      </div>
    </Panel>
  )
}
