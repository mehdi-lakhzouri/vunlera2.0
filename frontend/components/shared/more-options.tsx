"use client"

import * as React from "react"
import { ChevronDown } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"

/** Fields that most people leave as they are. */
export function MoreOptions({
  label = "More options",
  defaultOpen = false,
  hasMistake,
  children,
}: {
  label?: string
  defaultOpen?: boolean
  /** Opens them: a mistake is never hidden. */
  hasMistake: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = React.useState(defaultOpen)
  if (hasMistake && !open) setOpen(true)
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="group/more -ml-2 text-muted-foreground"
        >
          <ChevronDown
            data-icon="inline-start"
            className="transition-transform group-data-[state=open]/more:rotate-180 motion-reduce:transition-none"
          />
          {label}
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="flex flex-col gap-5 pt-4">
        {children}
      </CollapsibleContent>
    </Collapsible>
  )
}
