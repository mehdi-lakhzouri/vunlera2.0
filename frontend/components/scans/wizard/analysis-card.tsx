"use client"

import { useFormContext, useWatch } from "react-hook-form"
import { CircleOff, ListOrdered, Sparkles } from "lucide-react"

import { ChoiceField } from "@/components/forms/choice-field"
import { FormField } from "@/components/forms/fields"
import { Panel } from "@/components/shared/panel"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from "@/components/ui/input-group"
import type { ScanLimit } from "@/lib/api/models"
import { analysisLimit, type ScanValues } from "@/lib/scan-values"

const CHOICES = [
  {
    value: "OFF",
    label: "Off",
    icon: CircleOff,
    hint: "You choose later which findings to analyse.",
  },
  {
    value: "MAXIMUM",
    label: "Up to a maximum",
    icon: ListOrdered,
    hint: "The most serious findings first.",
  },
  {
    value: "ALL",
    label: "All findings",
    icon: Sparkles,
    hint: "It can be long, and expensive with a paid model.",
  },
] as const

/** Whether the agent looks at the findings without being asked again. */
export function AnalysisCard({ limits }: { limits: readonly ScanLimit[] }) {
  const { control } = useFormContext<ScanValues>()
  const chosen = useWatch({ control, name: "autoAnalysis" })
  const limit = analysisLimit(limits)
  return (
    <Panel
      title="AI analysis after the scan"
      icon={Sparkles}
      description="Once the scan is completed, the agent proposes a verdict for the findings that it supports. A person still decides."
    >
      <div className="flex flex-col gap-5">
        <ChoiceField
          control={control}
          name="autoAnalysis"
          label="Analyse automatically"
          choices={CHOICES}
          columns="md:grid-cols-3"
        />
        {chosen === "MAXIMUM" ? (
          <FormField
            control={control}
            name="maxFindings"
            label="Maximum for this scan"
            description="Findings that were already analysed, or that somebody decided about, are left out."
          >
            {({ value, onChange, ...field }) => (
              <InputGroup className="h-10 w-44">
                <InputGroupInput
                  {...field}
                  type="number"
                  inputMode="numeric"
                  min={limit?.minimum}
                  max={limit?.maximum}
                  value={Number.isFinite(value) ? (value as number) : ""}
                  onChange={({ target }) =>
                    onChange(target.value === "" ? NaN : Number(target.value))
                  }
                  className="tabular-nums"
                />
                <InputGroupAddon align="inline-end">
                  <InputGroupText className="text-xs">findings</InputGroupText>
                </InputGroupAddon>
              </InputGroup>
            )}
          </FormField>
        ) : null}
      </div>
    </Panel>
  )
}
