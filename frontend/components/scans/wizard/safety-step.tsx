"use client"

import Link from "next/link"
import { ArrowUpRight, Crosshair } from "lucide-react"

import { SafeguardsPanel, ScopePanel } from "@/components/scans/configuration-view"
import { CheckList, type Check } from "@/components/scans/scan-checks"
import { EmptyState } from "@/components/shared/empty-state"
import { Panel } from "@/components/shared/panel"
import { ScopeApproval } from "@/components/targets/scope-approval"
import { targetHref } from "@/components/targets/use-target-actions"
import { Button } from "@/components/ui/button"
import type { Project, Target } from "@/lib/api/models"

/** The scope belongs to the target: this step reads it, and lets approve it. */
export function SafetyStep({
  project,
  target,
  checks,
  ...safeguards
}: {
  project: Project | undefined
  target: Target | undefined
  checks: readonly Check[]
} & React.ComponentProps<typeof SafeguardsPanel>) {
  if (!project || !target) {
    return (
      <EmptyState
        icon={Crosshair}
        title="No target yet"
        description="Choose what to scan in the first step."
      />
    )
  }
  const { scope, scopeRevision, baseUrl } = target
  return (
    <div className="flex flex-col gap-5">
      <Panel
        title="Before it starts"
        description="Vunlera checks all of this again when the scan starts, and while it runs."
      >
        <CheckList checks={checks} />
      </Panel>
      {target.scopeStatus === "APPROVED" ? null : (
        <ScopeApproval project={project} target={target} />
      )}
      <ScopePanel scope={{ ...scope, revision: scopeRevision, baseUrl }} />
      <Button variant="outline" size="sm" asChild className="self-start">
        <Link href={targetHref(target)}>
          Change the scope on the target <ArrowUpRight data-icon="inline-end" />
        </Link>
      </Button>
      <SafeguardsPanel {...safeguards} />
    </div>
  )
}
