"use client"

import Link from "next/link"
import { useFormContext, useWatch } from "react-hook-form"
import { Crosshair, FolderOpen, ShieldAlert, Tag } from "lucide-react"

import { ChoiceField } from "@/components/forms/choice-field"
import { FormField, TextField } from "@/components/forms/fields"
import { ProjectPicker, TargetPicker } from "@/components/forms/search-select"
import { TYPES } from "@/components/scans/scan-meta"
import { AccessCard } from "@/components/scans/wizard/access-card"
import { AnalysisCard } from "@/components/scans/wizard/analysis-card"
import {
  BlockerBadge,
  TypeAvailability,
} from "@/components/scans/wizard/type-availability"
import {
  EngagementBadge,
  EnvironmentBadge,
  ScopeStatusBadge,
} from "@/components/shared/badges"
import { targetHref } from "@/components/targets/use-target-actions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Card, CardContent } from "@/components/ui/card"
import { FieldGroup } from "@/components/ui/field"
import type { Project, ScanOptions, Target } from "@/lib/api/models"
import { attacks, reportsAlerts } from "@/lib/scan-settings"
import { suggestedName, type ScanValues } from "@/lib/scan-values"

export function GeneralStep({
  options,
  project,
  target,
  locked,
}: {
  options: ScanOptions
  /** Those that are chosen, once loaded. */
  project: Project | undefined
  target: Target | undefined
  /** A draft stays on its target. */
  locked: boolean
}) {
  const { control, setValue } = useFormContext<ScanValues>()
  const [chosen, type] = useWatch({ control, name: ["project", "type"] })

  const choices = options.types.map(({ type, blocker }) => ({
    value: type,
    ...TYPES[type],
    disabled: !!blocker,
    mark: blocker ? <BlockerBadge code={blocker.code} /> : null,
  }))

  return (
    <div className="flex flex-col gap-5">
      <Card>
        <CardContent>
          <FieldGroup>
            <div className="grid items-start gap-5 md:grid-cols-2">
              <FormField
                control={control}
                name="project"
                icon={FolderOpen}
                label="Project"
                need="required"
              >
                {({ value, onChange, ...field }) => (
                  <ProjectPicker
                    {...field}
                    value={value as ScanValues["project"]}
                    disabled={locked}
                    placeholder="Choose a project"
                    onChange={(option) => {
                      onChange(option)
                      // A target belongs to one project, and a profile to one target.
                      setValue("target", null)
                      setValue("authProfileId", null)
                    }}
                  />
                )}
              </FormField>
              <FormField
                control={control}
                name="target"
                icon={Crosshair}
                label="Target"
                need="required"
              >
                {({ value, onChange, ...field }) => (
                  <TargetPicker
                    {...field}
                    projectId={chosen?.id}
                    disabled={locked}
                    value={value as ScanValues["target"]}
                    placeholder={chosen ? "Choose a target" : "Choose a project first"}
                    onChange={(option) => {
                      onChange(option)
                      setValue("authProfileId", null)
                    }}
                  />
                )}
              </FormField>
            </div>
            {project && target ? (
              <Glance project={project} target={target} attacked={attacks(type)} />
            ) : null}
            <ChoiceField
              control={control}
              name="type"
              label="What the scan does"
              need="required"
              choices={choices}
            />
            <TypeAvailability options={options} />
            <TextField
              control={control}
              name="name"
              icon={Tag}
              label="Name"
              need="optional"
              maxLength={120}
              placeholder={suggestedName(type)}
              description="Left empty, it takes the name shown here."
            />
          </FieldGroup>
        </CardContent>
      </Card>
      <AccessCard target={target} />
      {reportsAlerts(type) ? <AnalysisCard limits={options.limits} /> : null}
    </div>
  )
}

/** Whether the choice can be scanned: the last steps say what to do about it. */
function Glance({
  project,
  target,
  attacked,
}: {
  project: Project
  target: Target
  attacked: boolean
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-muted/25 p-3 animate-in fade-in-0 motion-reduce:animate-none">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <Link
          href={targetHref(target)}
          className="mr-auto min-w-0 rounded-sm font-mono break-all text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          {target.baseUrl}
        </Link>
        <span className="flex items-center gap-1.5">
          Environment <EnvironmentBadge value={target.environment} />
        </span>
        <span className="flex items-center gap-1.5">
          Scope <ScopeStatusBadge value={target.scopeStatus} />
        </span>
        <span className="flex items-center gap-1.5">
          Testing period <EngagementBadge value={project.engagementStatus} />
        </span>
      </div>
      {target.environment === "PRODUCTION" ? (
        <Alert className="border-red-500/40 bg-red-500/10">
          <ShieldAlert />
          <AlertTitle>This is a production environment</AlertTitle>
          <AlertDescription>
            {attacked
              ? "An attack can create, change or delete real data, and slow the application down for its users. Prefer a staging environment."
              : "Exploring it sends real requests to the servers of real users. Prefer the Fast preset, outside busy hours."}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}
