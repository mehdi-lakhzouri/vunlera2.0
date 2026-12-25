"use client"

import { Controller, useFormContext } from "react-hook-form"

import {
  SettingFields,
  SettingList,
  useScanChoices,
} from "@/components/scans/setting-field"
import { PresetNotice } from "@/components/scans/wizard/customise"
import { LevelToggle } from "@/components/scans/wizard/level-toggle"
import { RuleExceptions } from "@/components/scans/wizard/rule-exceptions"
import { Panel } from "@/components/shared/panel"
import { FieldDescription } from "@/components/ui/field"
import type { ScanOptions } from "@/lib/api/models"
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
  const choices = useScanChoices()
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
              <div className="flex flex-col gap-2.5">
                <LevelToggle
                  ref={ref}
                  label="Sensitivity"
                  levels={Object.keys(THRESHOLDS) as Threshold[]}
                  value={value}
                  onChange={onChange}
                />
                <FieldDescription className="text-xs">
                  {THRESHOLDS[value]}
                </FieldDescription>
              </div>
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
