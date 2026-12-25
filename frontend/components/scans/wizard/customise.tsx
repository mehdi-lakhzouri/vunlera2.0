"use client"

import { useFormContext } from "react-hook-form"
import { SlidersHorizontal } from "lucide-react"

import { PRESETS, PRESET_VALUES } from "@/components/scans/scan-meta"
import { useScanChoices } from "@/components/scans/setting-field"
import { ChoiceField } from "@/components/forms/choice-field"
import { Button } from "@/components/ui/button"
import type { ScanOptions } from "@/lib/api/models"
import { chosenSettings, startingSettings, type ScanValues } from "@/lib/scan-values"

export function PresetChoice() {
  const { control } = useFormContext<ScanValues>()
  return (
    <ChoiceField
      control={control}
      name="preset"
      label="How far it goes"
      choices={PRESET_VALUES.map((value) => ({ value, ...PRESETS[value] }))}
      columns="md:grid-cols-3"
    />
  )
}

/** Says that a preset is read-only, and offers to start from its values. */
export function PresetNotice({ options }: { options: ScanOptions }) {
  const { setValue } = useFormContext<ScanValues>()
  const { preset, settings } = useScanChoices()

  if (preset === "CUSTOM") {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <p>These values are yours. The limits are those of the platform.</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() =>
            setValue("settings", startingSettings(options), {
              shouldDirty: true,
              shouldValidate: true,
            })
          }
        >
          Reset to Balanced
        </Button>
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
      <p>These are the values of {PRESETS[preset].label}.</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          setValue("settings", chosenSettings({ preset, settings }, options))
          setValue("preset", "CUSTOM", { shouldDirty: true })
        }}
      >
        <SlidersHorizontal data-icon="inline-start" /> Customise
      </Button>
    </div>
  )
}
