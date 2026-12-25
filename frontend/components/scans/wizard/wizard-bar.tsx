"use client"

import { useFormContext } from "react-hook-form"
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  ChevronDown,
  FilePen,
  Play,
} from "lucide-react"

import { FormAlert, SubmitButton } from "@/components/forms/fields"
import type { Goal } from "@/components/scans/wizard/use-save-scan"
import { Button } from "@/components/ui/button"
import { ButtonGroup } from "@/components/ui/button-group"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ScanValues } from "@/lib/scan-values"

/** Always in reach: back, keep a draft, and what comes next. */
export function WizardBar({
  isFirst,
  isLast,
  canRun,
  canSave,
  onBack,
  onSave,
}: {
  isFirst: boolean
  isLast: boolean
  /** All that a scan needs is there. */
  canRun: boolean
  canSave: boolean
  onBack: () => void
  onSave: (goal: Goal) => void
}) {
  const { formState } = useFormContext<ScanValues>()
  const { isSubmitting, isSubmitSuccessful, submitCount, errors } = formState
  // Once saved, the page of the scan is opening.
  const pending = isSubmitting || isSubmitSuccessful

  return (
    <div className="sticky bottom-0 z-10 flex flex-col gap-2 bg-background/90 py-3 backdrop-blur-sm">
      <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
      <div className="flex flex-wrap items-center gap-2">
        {isFirst ? null : (
          <Button type="button" variant="ghost" onClick={onBack} disabled={pending}>
            <ArrowLeft data-icon="inline-start" /> Back
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          {isLast && !canRun ? null : (
            <Button
              type="button"
              variant="outline"
              className={isLast ? "max-sm:hidden" : undefined}
              disabled={pending || !canSave}
              onClick={() => onSave("draft")}
            >
              Save as draft
            </Button>
          )}
          {!isLast ? (
            <Button key="next" type="submit" disabled={pending}>
              Next <ArrowRight data-icon="inline-end" />
            </Button>
          ) : canRun ? (
            <StartButton pending={pending} disabled={!canSave} onSave={onSave} />
          ) : (
            <SubmitButton
              key="draft"
              type="button"
              pending={pending}
              disabled={!canSave}
              onClick={() => onSave("draft")}
            >
              Save as draft
            </SubmitButton>
          )}
        </div>
      </div>
    </div>
  )
}

function StartButton({
  pending,
  disabled,
  onSave,
}: {
  pending: boolean
  disabled: boolean
  onSave: (goal: Goal) => void
}) {
  return (
    <ButtonGroup>
      <SubmitButton
        type="button"
        pending={pending}
        disabled={disabled}
        // The second half of a double click on "Next".
        onClick={(event) => event.detail <= 1 && onSave("start")}
      >
        {pending ? null : <Play data-icon="inline-start" />}
        Start scan
      </SubmitButton>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="icon"
            aria-label="Other ways to save"
            disabled={pending || disabled}
            className="border-l border-primary-foreground/20"
          >
            <ChevronDown />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <DropdownMenuGroup>
            <DropdownMenuItem onSelect={() => onSave("validate")}>
              <BadgeCheck /> Validate, start later
            </DropdownMenuItem>
            <DropdownMenuItem className="sm:hidden" onSelect={() => onSave("draft")}>
              <FilePen /> Save as draft
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </ButtonGroup>
  )
}
