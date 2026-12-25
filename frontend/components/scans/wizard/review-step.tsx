"use client"

import { useFormContext, useWatch } from "react-hook-form"

import { CheckboxField } from "@/components/forms/fields"
import {
  AnalysisPanel,
  ChangesPanel,
  ExplorationPanel,
} from "@/components/scans/configuration-view"
import { MissingAlert, type Check } from "@/components/scans/scan-checks"
import { PRESETS, TYPES } from "@/components/scans/scan-meta"
import { DetailField, DetailSection } from "@/components/shared/detail-sheet"
import { LoadError } from "@/components/shared/load-error"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import type { ScanOptions, ScanPreview } from "@/lib/api/models"
import { changesOf } from "@/lib/scan-settings"
import { startingSettings, suggestedName, type ScanValues } from "@/lib/scan-values"

/** What the API would freeze, not what the form believes. */
export function ReviewStep({
  options,
  preview,
  checks,
}: {
  options: ScanOptions
  preview: {
    data: ScanPreview | undefined
    error: unknown
    refetch: () => unknown
  }
  checks: readonly Check[]
}) {
  const { control } = useFormContext<ScanValues>()
  const [name, project, target, type, preset] = useWatch({
    control,
    name: ["name", "project", "target", "type", "preset"],
  })
  const configuration = preview.data?.configuration

  return (
    <div className="flex flex-col gap-5">
      <MissingAlert checks={checks} />
      <DetailSection title="Summary">
        <DetailField label="Name" wide>
          {name.trim() || suggestedName(type)}
        </DetailField>
        <DetailField label="Project">{project?.label}</DetailField>
        <DetailField label="Target">{target?.label}</DetailField>
        <DetailField label="Type">{TYPES[type].label}</DetailField>
        <DetailField label="Preset">{PRESETS[preset].label}</DetailField>
      </DetailSection>
      {preview.error && !configuration ? (
        <LoadError error={preview.error} onRetry={() => void preview.refetch()} />
      ) : configuration ? (
        <>
          {preset === "CUSTOM" ? (
            <ChangesPanel
              changes={changesOf(configuration, startingSettings(options))}
            />
          ) : null}
          <ExplorationPanel settings={configuration} />
          <AnalysisPanel passiveScan={configuration.passiveScan} />
        </>
      ) : (
        <Skeleton className="h-64 rounded-3xl" />
      )}
      <Card>
        <CardContent>
          <CheckboxField
            control={control}
            name="authorised"
            need="required"
            label="I am allowed to test this application, and its team knows about it."
            description="Not needed to save a draft."
          />
        </CardContent>
      </Card>
    </div>
  )
}
