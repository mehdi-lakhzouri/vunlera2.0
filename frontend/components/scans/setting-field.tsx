"use client"

import { useFormContext, useWatch, type Path } from "react-hook-form"

import { FormField } from "@/components/forms/fields"
import { InfoTip } from "@/components/shared/info-tip"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import { Slider } from "@/components/ui/slider"
import type { ScanLimit } from "@/lib/api/models"
import {
  formatSetting,
  limitOf,
  settingPath,
  settingsOf,
  settingValue,
  type SettingInfo,
  type SettingSection,
} from "@/lib/scan-settings"
import type { ScanValues } from "@/lib/scan-values"

/** One number of a customization, between the limits that the API gives. */
function SettingField({
  setting,
  limits,
}: {
  setting: SettingInfo
  limits: readonly ScanLimit[]
}) {
  const { control } = useFormContext<ScanValues>()
  const { label, info, unit, scale } = setting
  const limit = limitOf(limits, setting)
  if (!limit) return null
  const [minimum, maximum] = [limit.minimum / scale, limit.maximum / scale]

  return (
    <FormField
      control={control}
      name={`settings.${settingPath(setting)}` as Path<ScanValues>}
      label={label}
      info={
        <InfoTip label={`About: ${label.toLowerCase()}`}>
          {info} From {formatSetting(setting, limit.minimum)} to{" "}
          {formatSetting(setting, limit.maximum)}.
        </InfoTip>
      }
    >
      {({ value, onChange, ...field }) => {
        const shown = (value as unknown as number) / scale
        const valid = Number.isFinite(shown)
        return (
          <div className="flex items-center gap-4">
            <Slider
              aria-label={label}
              className="flex-1"
              min={minimum}
              max={maximum}
              step={scale === 1 ? 1 : 64}
              value={[valid ? shown : minimum]}
              onValueChange={([next]) => onChange(next * scale)}
            />
            <InputGroup className="h-9 w-32 shrink-0">
              <InputGroupInput
                {...field}
                type="number"
                inputMode="numeric"
                min={minimum}
                max={maximum}
                value={valid ? shown : ""}
                onChange={({ target }) =>
                  onChange(target.value === "" ? NaN : Number(target.value) * scale)
                }
                className="text-right tabular-nums"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupText className="text-xs">{unit}</InputGroupText>
              </InputGroupAddon>
            </InputGroup>
          </div>
        )
      }}
    </FormField>
  )
}

/** Every number of a part of the customization. */
export const SettingFields = ({
  section,
  limits,
}: {
  section: SettingSection
  limits: readonly ScanLimit[]
}) => (
  <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
    {settingsOf(section).map((setting) => (
      <SettingField key={setting.key} setting={setting} limits={limits} />
    ))}
  </div>
)

/** The same numbers, only to read. */
export const SettingList = ({
  section,
  settings,
}: {
  section: SettingSection
  settings: Parameters<typeof settingValue>[0]
}) => (
  <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
    {settingsOf(section).map((setting) => {
      const value = settingValue(settings, setting)
      return (
        <div key={setting.key} className="min-w-0">
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {setting.label}
            <InfoTip label={`About: ${setting.label.toLowerCase()}`}>
              {setting.info}
            </InfoTip>
          </dt>
          <dd className="mt-0.5 text-sm font-medium tabular-nums">
            {value === undefined ? "—" : formatSetting(setting, value)}
          </dd>
        </div>
      )
    })}
  </dl>
)

/** What the form holds now, for the parts that show it. */
export function useScanChoices() {
  const { control } = useFormContext<ScanValues>()
  const [type, preset, settings] = useWatch({
    control,
    name: ["type", "preset", "settings"],
  })
  return { type, preset, settings }
}
