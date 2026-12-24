import type { Control, FieldPath, FieldValues } from "react-hook-form"
import type { LucideIcon } from "lucide-react"

import { FormField, type FieldNeed } from "@/components/forms/fields"
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

export interface Choice {
  value: string
  label: string
  icon: LucideIcon
  hint: string
  /** After its label, such as a `Badge`. */
  mark?: React.ReactNode
}

/** A few choices that each need an explanation, as cards. */
export function ChoiceField<T extends FieldValues>({
  control,
  name,
  icon,
  label,
  need,
  info,
  choices,
  onChoose,
}: {
  control: Control<T>
  name: FieldPath<T>
  icon?: LucideIcon
  label: string
  need?: FieldNeed
  info?: React.ReactNode
  choices: readonly Choice[]
  /** Once the form holds the new choice. */
  onChoose?: (value: string) => void
}) {
  return (
    <FormField {...{ control, name, icon, label, need, info }}>
      {({ value: chosen, onChange, ...field }) => (
        <RadioGroup
          {...field}
          aria-label={label}
          value={chosen as string}
          onValueChange={(next) => {
            onChange(next)
            onChoose?.(next)
          }}
          className="gap-2 sm:grid-cols-2"
        >
          {choices.map(({ value, label, icon: Icon, hint, mark }) => {
            const id = `${field.id}-${value}`
            return (
              <FieldLabel key={value} htmlFor={id}>
                <Field orientation="horizontal" className="p-3!">
                  <FieldContent>
                    <FieldTitle id={`${id}-title`}>
                      <Icon
                        className="size-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                      {label}
                      {mark}
                    </FieldTitle>
                    <FieldDescription id={`${id}-hint`} className="text-xs">
                      {hint}
                    </FieldDescription>
                  </FieldContent>
                  <RadioGroupItem
                    id={id}
                    value={value}
                    aria-labelledby={`${id}-title`}
                    aria-describedby={`${id}-hint`}
                  />
                </Field>
              </FieldLabel>
            )
          })}
        </RadioGroup>
      )}
    </FormField>
  )
}
