"use client"

import { Button } from "@/components/ui/button"
import { useHold } from "@/hooks/use-hold"
import { cn } from "@/lib/utils"

/** "Delete" → "Hold to delete" */
export const holdLabel = (label: string) =>
  `Hold to ${label.charAt(0).toLowerCase()}${label.slice(1)}`

/** Red on red is hard to read: the label gets darker, or lighter in the dark. */
export const HOLDING_COLOR =
  "[--holding:color-mix(in_oklab,var(--destructive)_10%,var(--foreground))]"

/** How long is left, behind a label. Its parent is `isolate overflow-hidden`. */
export function HoldProgress({ holding }: { holding: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-slot="hold-progress"
      className={cn(
        "absolute inset-0 -z-10 origin-left bg-destructive/25 transition-transform dark:bg-destructive/30",
        holding
          ? "scale-x-100 duration-1000 ease-linear"
          : "scale-x-0 duration-200 ease-out"
      )}
    />
  )
}

/** A button for what cannot be undone: a click is not enough. */
export function HoldButton({
  label,
  onHold,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "onClick"> & {
  label: string
  onHold: () => void
}) {
  const { holding, handlers } = useHold(onHold)
  return (
    <Button
      type="button"
      variant="destructive"
      {...props}
      {...handlers}
      // Assistive technology presses a button without a pointer or a key.
      onClick={(event) => {
        if (event.detail === 0) onHold()
      }}
      className={cn(
        "relative isolate touch-manipulation overflow-hidden",
        HOLDING_COLOR,
        holding && "text-(--holding)",
        className
      )}
    >
      <HoldProgress holding={holding} />
      {holdLabel(label)}
    </Button>
  )
}
