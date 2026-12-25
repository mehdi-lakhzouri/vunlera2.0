import { Check } from "lucide-react"

import { STEPS } from "@/components/scans/scan-meta"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { ScanStep } from "@/lib/api/models"
import { cn } from "@/lib/utils"

/**
 * The bar of one step. Null: ZAP gives no figure, and the bar says so by moving
 * without filling. Nothing is ever estimated here.
 */
export function StepBar({
  value,
  label,
  className,
}: {
  value: number | null
  /** Names the step, for screen readers. */
  label: string
  className?: string
}) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value ?? undefined}
      aria-valuetext={value === null ? "In progress" : `${value}%`}
      className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn(
          "h-full rounded-full",
          value === null
            ? "animate-working w-full motion-reduce:bg-primary/40"
            : "bg-primary transition-[width] duration-700 ease-out motion-reduce:transition-none",
        )}
        style={value === null ? undefined : { width: `${value}%` }}
      />
    </div>
  )
}

/**
 * Where a scan is among its steps: those that ended, the one that runs with ZAP's
 * own figure, and those to come.
 */
export function ScanTrack({
  steps,
  current,
  progress,
}: {
  steps: readonly ScanStep[]
  /** Null: waiting for its turn. */
  current: ScanStep | null
  progress: number | null
}) {
  const position = current ? steps.indexOf(current) : -1
  return (
    <ol className="flex gap-1.5" aria-label="Progress of the scan">
      {steps.map((step, index) => {
        const { label, hint, icon: Icon } = STEPS[step]
        const done = index < position
        const active = index === position
        return (
          <li
            key={step}
            aria-current={active ? "step" : undefined}
            className={cn(
              "min-w-0 flex-1 transition-[flex-grow] duration-500 ease-out motion-reduce:transition-none",
              // The step that runs is the one to look at.
              active && "grow-[2]",
            )}
          >
            {active ? (
              <StepBar value={progress} label={label} className="h-2" />
            ) : (
              <div
                aria-hidden="true"
                className={cn("h-2 rounded-full", done ? "bg-primary" : "bg-muted")}
              />
            )}
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  tabIndex={0}
                  className={cn(
                    "mt-2 flex w-fit max-w-full items-center gap-1.5 rounded-sm text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/30 [&_svg]:size-3.5 [&_svg]:shrink-0",
                    active ? "font-medium text-foreground" : "text-muted-foreground",
                  )}
                >
                  {done ? <Check className="text-primary" /> : <Icon />}
                  <span className={cn("truncate", !active && "max-md:sr-only")}>
                    {label}
                  </span>
                  {done ? <span className="sr-only">, done</span> : null}
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-64 text-pretty">{hint}</TooltipContent>
            </Tooltip>
          </li>
        )
      })}
    </ol>
  )
}
