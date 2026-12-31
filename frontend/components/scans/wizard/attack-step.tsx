"use client"

import { Controller, useFormContext, useWatch } from "react-hook-form"
import { TriangleAlert } from "lucide-react"

import { AttackOptions } from "@/components/scans/attack-view"
import {
  SettingFields,
  SettingList,
  useScanChoices,
} from "@/components/scans/setting-field"
import { AttackInputs } from "@/components/scans/wizard/attack-inputs"
import { AttackPolicy } from "@/components/scans/wizard/attack-policy"
import { AttackRules } from "@/components/scans/wizard/attack-rules"
import { PresetNotice } from "@/components/scans/wizard/customise"
import { LevelToggle } from "@/components/scans/wizard/level-toggle"
import { InfoTip } from "@/components/shared/info-tip"
import { Panel } from "@/components/shared/panel"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Field, FieldTitle } from "@/components/ui/field"
import type { ScanOptions } from "@/lib/api/models"
import { STRENGTHS, THRESHOLDS } from "@/lib/scan-attack"
import { chosenSettings, type ScanValues } from "@/lib/scan-values"
import { humanize } from "@/lib/utils"

export function AttackStep({ options }: { options: ScanOptions }) {
  const { control, setValue } = useFormContext<ScanValues>()
  const policyId = useWatch({ control, name: "policyId" })
  const choices = useScanChoices()
  const custom = choices.preset === "CUSTOM"
  const { activeScan } = chosenSettings(choices, options)

  return (
    <div className="flex flex-col gap-5">
      <Alert className="border-orange-500/30 bg-orange-500/10">
        <TriangleAlert />
        <AlertTitle>An attack changes the application</AlertTitle>
        <AlertDescription>
          ZAP sends the forms with unusual values: expect test data, messages and
          errors. Prefer a copy of the application, with a backup.
        </AlertDescription>
      </Alert>
      <AttackPolicy />
      <PresetNotice options={options} />
      <Panel title="Limits" description="They bound its duration, and its weight.">
        {custom ? (
          <SettingFields section="activeScan" limits={options.limits} />
        ) : (
          <SettingList section="activeScan" settings={{ activeScan }} />
        )}
      </Panel>
      <Panel
        title="Where it attacks"
        description="More places find more, and send many more requests."
      >
        {custom ? <AttackInputs /> : <AttackOptions attack={activeScan} />}
      </Panel>
      {custom ? <Levels /> : null}
      {policyId ? (
        <AttackRules
          policyId={policyId}
          attack={activeScan}
          onChange={
            custom
              ? (rules) =>
                  setValue("settings.activeScan.rules", rules, { shouldDirty: true })
              : undefined
          }
        />
      ) : null}
    </div>
  )
}

const POLICY = "POLICY"

const LEVELS = [
  {
    name: "settings.activeScan.attackStrength",
    label: "Strength",
    info: "How many requests each rule sends. More finds more, and takes longer.",
    levels: STRENGTHS,
  },
  {
    name: "settings.activeScan.alertThreshold",
    label: "Threshold",
    info: "How sure a rule must be before it reports something. A low one reports more false alerts.",
    levels: THRESHOLDS.filter((level) => level !== "OFF"),
  },
] as const

/** For every rule at once. The list below has the last word. */
function Levels() {
  const { control } = useFormContext<ScanValues>()
  return (
    <Panel
      title="How hard it tries"
      description="For every rule of the policy, unless you say otherwise for one of them below. When the policy gives no level to a rule, the scan runs it on Medium."
    >
      <div className="grid gap-5 lg:grid-cols-2">
        {LEVELS.map(({ name, label, info, levels }) => (
          <Field key={name} className="gap-2">
            <div className="flex items-center gap-1.5">
              <FieldTitle>{label}</FieldTitle>
              <InfoTip label={`About: ${label.toLowerCase()}`}>{info}</InfoTip>
            </div>
            <Controller
              control={control}
              name={name}
              render={({ field: { value, onChange, ref } }) => (
                <LevelToggle
                  ref={ref}
                  label={`${label} of every rule`}
                  levels={[POLICY, ...levels]}
                  value={value ?? POLICY}
                  nameOf={(level) =>
                    level === POLICY ? "As in the policy" : humanize(level)
                  }
                  onChange={(next) => onChange(next === POLICY ? null : next)}
                />
              )}
            />
          </Field>
        ))}
      </div>
    </Panel>
  )
}
