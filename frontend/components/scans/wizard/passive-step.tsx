"use client"

import { Controller, useFormContext, useWatch } from "react-hook-form"
import { ScanSearch } from "lucide-react"

import {
  SettingFields,
  SettingList,
  useScanChoices,
} from "@/components/scans/setting-field"
import { PresetNotice } from "@/components/scans/wizard/customise"
import { RuleExceptions } from "@/components/scans/wizard/rule-exceptions"
import { EmptyState } from "@/components/shared/empty-state"
import { Panel } from "@/components/shared/panel"
import { Button } from "@/components/ui/button"
import { FieldDescription } from "@/components/ui/field"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { ScanOptions } from "@/lib/api/models"
import { analyses } from "@/lib/scan-settings"
import { chosenSettings, type ScanValues } from "@/lib/scan-values"
import { humanize } from "@/lib/utils"

const THRESHOLDS = {
  LOW: "Reports everything that looks wrong. Expect more false alerts to sort out.",
  MEDIUM: "What ZAP recommends: a balance between missed problems and false alerts.",
  HIGH: "Reports only what ZAP is sure about. Real problems may be missed.",
}
type Threshold = keyof typeof THRESHOLDS

export function PassiveStep({ options }: { options: ScanOptions }) {
  const { control, setValue } = useFormContext<ScanValues>()
  const type = useWatch({ control, name: "type" })
  const choices = useScanChoices()

  if (!analyses(type)) {
    return (
      <div className="rounded-3xl border border-dashed">
        <EmptyState
          icon={ScanSearch}
          title="A discovery has no analysis"
          description="It only lists the pages of the application. Nothing to set here."
        >
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setValue("type", "BASELINE", { shouldDirty: true })}
          >
            Analyse the answers too
          </Button>
        </EmptyState>
      </div>
    )
  }

  const custom = choices.preset === "CUSTOM"
  const { passiveScan } = chosenSettings(choices, options)
  return (
    <div className="flex flex-col gap-5">
      <PresetNotice options={options} />
      <Panel
        title="Sensitivity"
        description="How sure ZAP must be before it reports something. For every rule, unless you say otherwise below."
      >
        {custom ? (
          <Controller
            control={control}
            name="settings.passiveScan.alertThreshold"
            render={({ field: { value, onChange, ref } }) => (
              <ThresholdToggle ref={ref} value={value} onChange={onChange} />
            )}
          />
        ) : (
          <p className="text-sm">
            <strong className="font-medium">
              {humanize(passiveScan.alertThreshold)}
            </strong>
            <span className="block text-muted-foreground">
              {THRESHOLDS[passiveScan.alertThreshold]}
            </span>
          </p>
        )}
      </Panel>
      <Panel
        title="Limits"
        description="They keep a large application from filling the results with the same alert."
      >
        {custom ? (
          <SettingFields section="passiveScan" limits={options.limits} />
        ) : (
          <SettingList section="passiveScan" settings={{ passiveScan }} />
        )}
      </Panel>
      <RuleExceptions
        rules={passiveScan.rules}
        threshold={passiveScan.alertThreshold}
        onChange={
          custom
            ? (rules) =>
                setValue("settings.passiveScan.rules", rules, { shouldDirty: true })
            : undefined
        }
      />
    </div>
  )
}

function ThresholdToggle({
  ref,
  value,
  onChange,
}: {
  ref: React.Ref<HTMLDivElement>
  value: Threshold
  onChange: (value: Threshold) => void
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <ToggleGroup
        ref={ref}
        type="single"
        variant="outline"
        spacing={0}
        aria-label="Sensitivity"
        value={value}
        // Empty when the current one is pressed again.
        onValueChange={(next) => next && onChange(next as Threshold)}
      >
        {(Object.keys(THRESHOLDS) as Threshold[]).map((threshold) => (
          <ToggleGroupItem key={threshold} value={threshold} className="px-4">
            {humanize(threshold)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <FieldDescription className="text-xs">{THRESHOLDS[value]}</FieldDescription>
    </div>
  )
}
