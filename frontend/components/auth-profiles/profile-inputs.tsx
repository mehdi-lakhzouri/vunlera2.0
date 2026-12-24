"use client"

import type { Control } from "react-hook-form"
import { KeyRound, UserRound, type LucideIcon } from "lucide-react"

import { FormField, type FieldNeed } from "@/components/forms/fields"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupText,
  InputGroupTextarea,
} from "@/components/ui/input-group"
import {
  PASSWORD,
  toPath,
  USERNAME,
  type AuthProfileValues,
} from "@/lib/auth-profile-values"

interface Props {
  control: Control<AuthProfileValues>
  icon: LucideIcon
  label: string
  need: FieldNeed
  info: React.ReactNode
  description?: string
}

/** An address of the application: only what follows its origin is typed. */
export function AddressField({
  origin,
  name,
  placeholder,
  ...field
}: Props & {
  origin: string
  name: "loginUrl" | "proofUrl" | "logoutUrl"
  placeholder: string
}) {
  return (
    <FormField {...field} name={name}>
      {({ value, onChange, ...input }) => {
        const text = String(value)
        return (
          <InputGroup className="h-10">
            {/^https?:/i.test(text) ? null : (
              <InputGroupAddon className="max-w-1/2 shrink">
                <InputGroupText className="min-w-0 font-mono text-xs">
                  <span className="truncate" title={origin}>
                    {origin}
                  </span>
                </InputGroupText>
              </InputGroupAddon>
            )}
            <InputGroupInput
              {...input}
              value={text}
              // A pasted address of the application becomes its path.
              onChange={(event) =>
                onChange(toPath(origin, event.target.value.trimStart()))
              }
              placeholder={placeholder}
              inputMode="url"
              autoComplete="off"
              spellCheck={false}
              className="h-full font-mono text-sm"
            />
          </InputGroup>
        )
      }}
    </FormField>
  )
}

const PLACEHOLDERS = [
  { text: USERNAME, label: "User name", icon: UserRound },
  { text: PASSWORD, label: "Password", icon: KeyRound },
]

/** What ZAP sends, with the places where it writes the account. */
export function TemplateField({
  name,
  ...field
}: Props & { name: "formBody" | "jsonBody" }) {
  return (
    <FormField {...field} name={name}>
      {({ value, onChange, ...input }) => (
        <InputGroup>
          <InputGroupTextarea
            {...input}
            value={String(value)}
            onChange={onChange}
            autoComplete="off"
            spellCheck={false}
            className="min-h-20 font-mono text-xs break-all"
          />
          <InputGroupAddon align="block-end" className="flex-wrap border-t">
            <InputGroupText className="text-xs">
              Replace the selection with
            </InputGroupText>
            {PLACEHOLDERS.map(({ text, label, icon: Icon }) => (
              <InputGroupButton
                key={text}
                variant="outline"
                onClick={() => {
                  const area = document.getElementById(
                    input.id
                  ) as HTMLTextAreaElement
                  area.setRangeText(
                    text,
                    area.selectionStart,
                    area.selectionEnd,
                    "end"
                  )
                  onChange(area.value)
                  area.focus()
                }}
              >
                <Icon data-icon="inline-start" />
                {label}
              </InputGroupButton>
            ))}
          </InputGroupAddon>
        </InputGroup>
      )}
    </FormField>
  )
}
