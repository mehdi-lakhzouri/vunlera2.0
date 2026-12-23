"use client"

import * as React from "react"
import {
  Ban,
  CircleCheck,
  CircleHelp,
  CircleSlash,
  Crosshair,
  type LucideIcon,
} from "lucide-react"

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"
import type { Verdict } from "@/lib/target-scope"
import { cn } from "@/lib/utils"

const ANSWERS: Record<
  Verdict["kind"],
  { icon: LucideIcon; tone: string; title: string }
> = {
  IN: {
    icon: CircleCheck,
    tone: "text-green-700 dark:text-green-400",
    title: "In scope",
  },
  EXCLUDED: { icon: Ban, tone: "text-destructive", title: "Out of scope" },
  NOT_INCLUDED: {
    icon: CircleSlash,
    tone: "text-destructive",
    title: "Out of scope",
  },
  OTHER_ORIGIN: {
    icon: CircleSlash,
    tone: "text-destructive",
    title: "Out of scope",
  },
  UNREADABLE: {
    icon: CircleHelp,
    tone: "text-muted-foreground",
    title: "Not an address yet",
  },
}

function reason(verdict: Verdict): string {
  switch (verdict.kind) {
    case "IN":
      return `Allowed by ${verdict.path}`
    case "EXCLUDED":
      return `Excluded by ${verdict.path}`
    case "NOT_INCLUDED":
      return "No included path covers it"
    case "OTHER_ORIGIN":
      return `${verdict.origin} is not one of the addresses`
    case "UNREADABLE":
      return "Write a path such as /login, or a full http(s) address"
  }
}

/** Tells whether an address belongs to a scope. Nothing is sent. */
export function ScopeProbe({
  value,
  onChange,
  verdict,
}: {
  value: string
  onChange: (value: string) => void
  verdict: Verdict | undefined
}) {
  const hint = React.useId()
  const answer = verdict && ANSWERS[verdict.kind]
  return (
    <div className="rounded-2xl bg-muted/50 p-3">
      <InputGroup className="h-10 bg-background">
        <InputGroupAddon>
          <Crosshair />
        </InputGroupAddon>
        <InputGroupInput
          aria-label="Try an address on this scope"
          aria-describedby={hint}
          placeholder="Try a path or an address: /login"
          value={value}
          spellCheck={false}
          autoCapitalize="none"
          autoComplete="off"
          className="font-mono text-sm"
          onChange={(event) => onChange(event.target.value)}
        />
      </InputGroup>
      <p
        id={hint}
        role="status"
        className="mt-2 flex min-h-5 items-start gap-1.5 px-1 text-xs text-muted-foreground"
      >
        {verdict && answer ? (
          <>
            <answer.icon className={cn("size-4 shrink-0", answer.tone)} aria-hidden="true" />
            <span className="min-w-0 wrap-anywhere">
              <span className={cn("font-medium", answer.tone)}>{answer.title}.</span>{" "}
              {reason(verdict)}.
            </span>
          </>
        ) : (
          "Tells whether tests may reach it. Nothing is sent."
        )}
      </p>
    </div>
  )
}
