"use client"

import * as React from "react"
import { Info } from "lucide-react"

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

/** An (i) that explains what it follows, on hover, focus or touch. */
export function InfoTip({
  label,
  children,
}: {
  /** Names what is explained, for screen readers. */
  label: string
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger
        type="button"
        aria-label={label}
        // A press would close it, and a touch screen has no hover.
        onPointerDown={(event) => event.preventDefault()}
        onClick={(event) => {
          event.preventDefault()
          setOpen(true)
        }}
        className="relative rounded-full text-muted-foreground transition-colors outline-none after:absolute after:-inset-2 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
      >
        <Info className="size-3.5" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent sideOffset={6} className="max-w-64 text-pretty">
        {children}
      </TooltipContent>
    </Tooltip>
  )
}
