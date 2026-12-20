"use client"

import { ChevronDown, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import type { Period } from "@/lib/project-values"
import { cn, formatDate, startOfDay, toDay } from "@/lib/utils"

const toDate = (day: string) => new Date(startOfDay(day))

/** Two days on one calendar. The first click is a period of one day. */
export function PeriodPicker({
  value,
  onChange,
  onBlur,
  ...field
}: {
  value: Period | null
  onChange: (value: Period | null) => void
  onBlur?: () => void
  id?: string
  "aria-invalid"?: boolean
  "aria-describedby"?: string
}) {
  const range = value && {
    from: toDate(value.startsOn),
    to: toDate(value.endsOn),
  }
  return (
    <div className="flex items-center gap-2">
      <Popover modal>
        <PopoverTrigger asChild>
          <Button
            {...field}
            type="button"
            variant="outline"
            onBlur={onBlur}
            className={cn(
              "h-10 min-w-0 flex-1 justify-between font-normal",
              !value && "text-muted-foreground"
            )}
          >
            <span className="truncate">
              {value
                ? `${formatDate(startOfDay(value.startsOn))} – ${formatDate(startOfDay(value.endsOn))}`
                : "Pick the first and last day"}
            </span>
            <ChevronDown className="size-4 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-0">
          <Calendar
            mode="range"
            autoFocus
            weekStartsOn={1}
            defaultMonth={range?.from}
            selected={range ?? undefined}
            onSelect={(next) =>
              onChange(
                next?.from
                  ? {
                      startsOn: toDay(next.from),
                      endsOn: toDay(next.to ?? next.from),
                    }
                  : null
              )
            }
          />
        </PopoverContent>
      </Popover>
      {value ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Clear the testing period"
          onClick={() => onChange(null)}
        >
          <X className="size-4" />
        </Button>
      ) : null}
    </div>
  )
}
