"use client"

import Link from "next/link"
import { useFormContext, useWatch } from "react-hook-form"
import { Crosshair, FolderOpen, ShieldAlert, Tag } from "lucide-react"

import { ChoiceField } from "@/components/forms/choice-field"
import { FormField, TextField } from "@/components/forms/fields"
import { ProjectPicker, TargetPicker } from "@/components/forms/search-select"
import { TYPE_VALUES, TYPES } from "@/components/scans/scan-meta"
import {
  EngagementBadge,
  EnvironmentBadge,
  ScopeStatusBadge,
} from "@/components/shared/badges"
import { targetHref } from "@/components/targets/use-target-actions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { FieldGroup } from "@/components/ui/field"
import type { Project, ScanOptions, Target } from "@/lib/api/models"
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

  const runs = (type: string) =>
    options.types.find((option) => option.type === type)?.canBeValidated
  const choices = TYPE_VALUES.map((value) => ({
    value,
    ...TYPES[value],
    disabled: !runs(value),
    mark: runs(value) ? null : <Badge variant="outline">Not available yet</Badge>,
  }))

  return (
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
                    // A target belongs to one project.
                    setValue("target", null)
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
                  onChange={onChange}
                />
              )}
            </FormField>
          </div>
          {project && target ? <Glance project={project} target={target} /> : null}
          <ChoiceField
            control={control}
            name="type"
            label="What the scan does"
            need="required"
            choices={choices}
          />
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
  )
}

/** Whether the choice can be scanned: the last steps say what to do about it. */
function Glance({ project, target }: { project: Project; target: Target }) {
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
            Exploring it sends real requests to real users&apos; servers. Prefer the
            Fast preset, outside busy hours.
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  )
}
