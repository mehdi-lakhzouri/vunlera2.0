"use client"

import { Controller, useFormContext, useWatch } from "react-hook-form"

import { FormField } from "@/components/forms/fields"
import { ExcludedParameters } from "@/components/scans/wizard/excluded-parameters"
import { InfoTip } from "@/components/shared/info-tip"
import { MoreOptions } from "@/components/shared/more-options"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type {
  ExcludedParameter,
  ScanAttackInput,
  ScanBodyFormat,
} from "@/lib/api/models"
import {
  BODY_FORMAT_VALUES,
  BODY_FORMATS,
  INPUT_VALUES,
  INPUTS,
  sorted,
  SWITCH_VALUES,
  SWITCHES,
} from "@/lib/scan-attack"
import type { ScanValues } from "@/lib/scan-values"

/** Where ZAP writes its attacks, and what it must leave alone. */
export function AttackInputs() {
  const { control } = useFormContext<ScanValues>()
  const inputs = useWatch({ control, name: "settings.activeScan.inputs" })
  return (
    <FieldGroup>
      <FormField control={control} name="settings.activeScan.inputs" label="Attacked">
        {({ value, onChange, ref, id, ...field }) => {
          const chosen = value as unknown as ScanAttackInput[]
          return (
            <div
              ref={ref}
              id={id}
              role="group"
              tabIndex={-1}
              aria-label="What ZAP attacks"
              aria-describedby={field["aria-describedby"]}
              className="grid gap-2 outline-none sm:grid-cols-2"
            >
              {INPUT_VALUES.map((input) => {
                const { label, hint } = INPUTS[input]
                const own = `${id}-${input}`
                return (
                  <FieldLabel key={input} htmlFor={own}>
                    <Field orientation="horizontal" className="p-3!">
                      <Checkbox
                        id={own}
                        aria-labelledby={`${own}-title`}
                        aria-describedby={`${own}-hint`}
                        checked={chosen.includes(input)}
                        onCheckedChange={(on) =>
                          onChange(
                            on === true
                              ? sorted([...chosen, input], INPUT_VALUES)
                              : chosen.filter((other) => other !== input),
                          )
                        }
                      />
                      <FieldContent>
                        <FieldTitle id={`${own}-title`}>{label}</FieldTitle>
                        <FieldDescription id={`${own}-hint`} className="text-xs">
                          {hint}
                        </FieldDescription>
                      </FieldContent>
                    </Field>
                  </FieldLabel>
                )
              })}
            </div>
          )
        }}
      </FormField>

      {inputs.includes("POST_DATA") ? (
        <FormField
          control={control}
          name="settings.activeScan.bodyFormats"
          label="Bodies read value by value"
          info={
            <InfoTip label="About the bodies">
              ZAP takes these formats apart, and attacks each value that they hold.
            </InfoTip>
          }
        >
          {({ value, onChange, ref, id }) => (
            <ToggleGroup
              ref={ref}
              id={id}
              type="multiple"
              variant="outline"
              aria-label="Bodies read value by value"
              className="flex-wrap"
              value={value as unknown as ScanBodyFormat[]}
              onValueChange={(next) =>
                onChange(sorted(next as ScanBodyFormat[], BODY_FORMAT_VALUES))
              }
            >
              {BODY_FORMAT_VALUES.map((format) => (
                <ToggleGroupItem key={format} value={format} className="px-3">
                  {BODY_FORMATS[format]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          )}
        </FormField>
      ) : null}

      <Field className="gap-2">
        <div className="flex items-center gap-1.5">
          <FieldTitle>Parameters left alone</FieldTitle>
          <InfoTip label="About the parameters left alone">
            By their exact name, such as one that signs out or that sends an e-mail.
          </InfoTip>
        </div>
        <Controller
          control={control}
          name="settings.activeScan.excludedParameters"
          render={({ field: { value, onChange } }) => (
            <ExcludedParameters
              value={value as ExcludedParameter[]}
              onChange={onChange}
            />
          )}
        />
      </Field>

      <MoreOptions label="More ways to attack" hasMistake={false}>
        {SWITCH_VALUES.map((key) => (
          <Controller
            key={key}
            control={control}
            name={`settings.activeScan.${key}`}
            render={({ field: { value, onChange, ...field } }) => (
              <Field orientation="horizontal">
                <FieldContent>
                  <FieldLabel htmlFor={`attack-${key}`}>
                    {SWITCHES[key].label}
                  </FieldLabel>
                  <FieldDescription className="text-xs">
                    {SWITCHES[key].hint}
                  </FieldDescription>
                </FieldContent>
                <Switch
                  {...field}
                  id={`attack-${key}`}
                  checked={value}
                  onCheckedChange={onChange}
                />
              </Field>
            )}
          />
        ))}
      </MoreOptions>
    </FieldGroup>
  )
}
