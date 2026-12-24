import Link from "next/link"
import { CheckCircle2, CircleDashed } from "lucide-react"

import { capabilityHref, STAGES } from "@/components/zap/capabilities/capability-meta"
import type { Capability } from "@/components/zap/capabilities/use-capabilities"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

/** A test of ZAP from its first step to its last, and what does each of them. */
export function CapabilityFlow({
  capabilities,
  matches,
  compact = false,
  onOpen,
}: {
  capabilities: Capability[]
  /** The others stay, but fade: the order of the steps still has to be read. */
  matches?: (capability: Capability) => boolean
  /** Names only. */
  compact?: boolean
  /** Without it, each one leads to its page. */
  onOpen?: (capability: Capability) => void
}) {
  return (
    <ol className="grid gap-x-3 xl:grid-cols-5">
      {STAGES.map(({ id, label, text, optional }, index) => {
        const inStage = capabilities.filter(({ stage }) => stage === id)
        const ready = inStage.some(({ available }) => available)
        const last = index === STAGES.length - 1
        return (
          <li
            key={id}
            className="relative grid grid-cols-[2rem_minmax(0,1fr)] gap-x-3 pb-6 last:pb-0 xl:flex xl:flex-col xl:pb-0"
          >
            {/* The line to the next step: down on a phone, across on a large screen. */}
            {last ? null : (
              <span
                aria-hidden
                className="absolute top-9 bottom-1 left-4 w-px bg-border xl:top-4 xl:-right-2 xl:bottom-auto xl:left-10 xl:h-px xl:w-auto"
              />
            )}
            <span
              aria-hidden
              className={cn(
                "flex size-8 items-center justify-center rounded-full text-sm font-semibold tabular-nums",
                ready
                  ? "bg-primary text-primary-foreground"
                  : "border border-dashed border-foreground/30 text-muted-foreground",
              )}
            >
              {index + 1}
            </span>
            <div className="flex min-w-0 flex-1 flex-col xl:mt-3">
              <h3 className="flex min-h-8 flex-wrap items-center gap-2 text-sm font-semibold xl:min-h-0">
                {label}
                {optional ? (
                  <Badge variant="outline" className="font-normal">
                    If needed
                  </Badge>
                ) : null}
              </h3>
              <p
                className={cn(
                  "mt-0.5 text-xs text-pretty text-muted-foreground",
                  !compact && "xl:min-h-12",
                )}
              >
                {text}
              </p>
              <ul className="mt-3 flex flex-col gap-2">
                {inStage.map((capability) => (
                  <li key={capability.name}>
                    <Step
                      capability={capability}
                      compact={compact}
                      faded={matches ? !matches(capability) : false}
                      onOpen={onOpen}
                    />
                  </li>
                ))}
              </ul>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function Step({
  capability,
  compact,
  faded,
  onOpen,
}: {
  capability: Capability
  compact: boolean
  faded: boolean
  onOpen?: (capability: Capability) => void
}) {
  const { name, label, icon: Icon, description, available } = capability
  const State = available ? CheckCircle2 : CircleDashed
  const className = cn(
    "flex w-full flex-col gap-1.5 border text-left transition-[box-shadow,opacity] outline-none hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/30",
    compact ? "rounded-xl px-3 py-2" : "rounded-2xl p-3",
    available ? "bg-card" : "border-dashed",
    faded && "opacity-35",
  )
  const content = (
    <>
      <span className="flex items-center gap-2 text-sm font-medium">
        <Icon
          aria-hidden
          className={cn(
            "size-4 shrink-0",
            available ? "text-primary" : "text-muted-foreground",
          )}
        />
        <span className={cn("min-w-0 flex-1", !available && "text-muted-foreground")}>
          {label}
        </span>
        <State
          role="img"
          aria-label={available ? "Available" : "Unavailable"}
          className={cn(
            "size-4 shrink-0",
            available
              ? "text-green-600 dark:text-green-500"
              : "text-muted-foreground",
          )}
        />
      </span>
      {compact ? null : (
        <span className="text-xs text-pretty text-muted-foreground">
          {description}
        </span>
      )}
    </>
  )
  return onOpen ? (
    <button type="button" onClick={() => onOpen(capability)} className={className}>
      {content}
    </button>
  ) : (
    <Link href={capabilityHref(name)} className={className}>
      {content}
    </Link>
  )
}
