import * as React from "react"

import { cn } from "@/lib/utils"

export function ProviderProgress({ step, label }: { step: number; label: string }) {
  const heading = React.useRef<HTMLHeadingElement>(null)
  React.useEffect(() => {
    if (step > 1) heading.current?.focus()
  }, [step])

  return (
    <div className="space-y-2">
      <h2
        ref={heading}
        tabIndex={-1}
        className="flex items-center justify-between gap-2 text-sm font-medium outline-none"
      >
        <span className="text-xs text-muted-foreground">Step {step} of 3</span>
        <span>{label}</span>
      </h2>
      <div aria-hidden="true" className="grid grid-cols-3 gap-1.5">
        {[1, 2, 3].map((index) => (
          <div
            key={index}
            className={cn("h-1 rounded-full", index <= step ? "bg-primary" : "bg-muted")}
          />
        ))}
      </div>
    </div>
  )
}
