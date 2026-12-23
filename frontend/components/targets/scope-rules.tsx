"use client"

import * as React from "react"
import {
  Ban,
  CircleCheck,
  Globe,
  Lock,
  Plus,
  Trash2,
  type LucideIcon,
} from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { ScrollArea } from "@/components/ui/scroll-area"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import type { TargetScope } from "@/lib/api/models"
import {
  coveringPath,
  readRule,
  type RuleKind,
  type ScopeList,
  type Verdict,
} from "@/lib/target-scope"
import { cn } from "@/lib/utils"

/** Drawn over what stays out of bounds, as on a survey map. */
export const HATCHED =
  "bg-[repeating-linear-gradient(135deg,color-mix(in_oklab,var(--destructive)_14%,transparent)_0_1.5px,transparent_1.5px_8px)]"

/** Longer lists scroll, so that both columns stay in sight. */
const MAX_ROWS = 7

interface ScopeRulesProps {
  scope: TargetScope
  /** The target's own address. It cannot leave the scope. */
  baseOrigin?: string
  /** What is on the server, to mark what is new. */
  saved?: TargetScope
  /** Points at the rule that decided for an address being tried. */
  verdict?: Verdict
  /** Read-only without it. */
  onChange?: (scope: TargetScope) => void
  /** What is typed and not a rule yet. */
  onTyping?: (text: string) => void
}

/** The rules of a scope: the addresses, what is included and what is excluded. */
export function ScopeRules({
  scope,
  baseOrigin,
  saved,
  verdict,
  onChange,
  onTyping,
}: ScopeRulesProps) {
  const { allowedOrigins, includePaths } = scope
  const rowsOf = (list: ScopeList, noteOf?: (value: string) => string | null) =>
    scope[list].map((value) => ({
      value,
      note: noteOf?.(value),
      isNew: !!saved && !saved[list].includes(value),
      onRemove:
        onChange &&
        (() =>
          onChange({
            ...scope,
            [list]: scope[list].filter((other) => other !== value),
          })),
    }))

  return (
    <div className="space-y-4">
      {onChange ? (
        <RuleInput scope={scope} onChange={onChange} onTyping={onTyping} />
      ) : null}
      <RuleGroup
        icon={Globe}
        title="Addresses"
        hint={allowedOrigins.length > 1 ? "Same paths on each one" : undefined}
        empty="Fill in the target's address first."
        rows={rowsOf("allowedOrigins", (origin) =>
          origin === baseOrigin ? "Target's own" : null,
        )}
        locked={baseOrigin}
      />
      <div className="grid items-start gap-4 md:grid-cols-2">
        <RuleGroup
          icon={CircleCheck}
          iconClassName="text-green-600 dark:text-green-500"
          title="Include"
          empty="Nothing can be tested. Add at least one path."
          rows={rowsOf("includePaths", (path) => {
            if (path === "/") return "Everything"
            const wider = coveringPath(
              includePaths.filter((other) => other !== path),
              path,
            )
            return wider ? `Already in ${wider}` : null
          })}
          decisive={verdict?.kind === "IN" ? verdict.path : undefined}
        />
        <RuleGroup
          icon={Ban}
          iconClassName="text-destructive"
          rowClassName={HATCHED}
          title="Exclude"
          empty="Nothing is left out."
          rows={rowsOf("excludePaths", (path) =>
            coveringPath(includePaths, path) ? null : "Not included anyway",
          )}
          decisive={verdict?.kind === "EXCLUDED" ? verdict.path : undefined}
        />
      </div>
    </div>
  )
}

interface Row {
  value: string
  note?: string | null
  isNew: boolean
  onRemove?: () => void
}

function RuleGroup({
  icon: Icon,
  iconClassName = "text-muted-foreground",
  rowClassName,
  title,
  hint,
  empty,
  rows,
  locked,
  decisive,
}: {
  icon: LucideIcon
  iconClassName?: string
  rowClassName?: string
  title: string
  hint?: string
  empty: string
  rows: Row[]
  /** The row that cannot be removed. */
  locked?: string
  /** The row that decided for the address being tried. */
  decisive?: string
}) {
  const heading = React.useId()
  const list = (
    <ul aria-labelledby={heading} className="divide-y">
      {rows.map(({ value, note, isNew, onRemove }) => (
        <li
          key={value}
          className={cn(
            "flex min-h-11 items-center gap-2.5 py-1.5 pr-1.5 pl-3 transition-shadow",
            rowClassName,
            decisive === value && "ring-2 ring-ring ring-inset",
          )}
        >
          <Icon
            className={cn("size-4 shrink-0", iconClassName)}
            aria-hidden="true"
          />
          <code className="min-w-0 flex-1 font-mono text-sm break-all">{value}</code>
          {note ? (
            <span className="shrink-0 text-xs text-muted-foreground">{note}</span>
          ) : null}
          {isNew ? <Badge variant="secondary">New</Badge> : null}
          {!onRemove ? null : locked === value ? (
            <span className="flex size-8 shrink-0 items-center justify-center text-muted-foreground">
              <Lock className="size-3.5" aria-hidden="true" />
            </span>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${value}`}
                  onClick={onRemove}
                >
                  <Trash2 className="text-muted-foreground" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Remove</TooltipContent>
            </Tooltip>
          )}
        </li>
      ))}
    </ul>
  )
  return (
    <section className="min-w-0 overflow-hidden rounded-2xl border">
      <div className="flex items-center gap-2 border-b bg-muted/40 px-3 py-2">
        <h3 id={heading} className="text-sm font-medium">
          {title}
        </h3>
        <Badge variant="outline" className="tabular-nums">
          {rows.length}
        </Badge>
        {hint ? (
          <span className="ml-auto text-xs text-muted-foreground">{hint}</span>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="px-3 py-5 text-center text-sm text-muted-foreground">
          {empty}
        </p>
      ) : rows.length > MAX_ROWS ? (
        <ScrollArea className="h-80">{list}</ScrollArea>
      ) : (
        list
      )}
    </section>
  )
}

const KINDS = {
  INCLUDE: { icon: CircleCheck, label: "Include" },
  EXCLUDE: { icon: Ban, label: "Exclude" },
} as const

function effectOf({ list, value }: { list: ScopeList; value: string }) {
  if (list === "allowedOrigins") {
    return `Opens ${value} to tests, with the same paths.`
  }
  if (list === "excludePaths") {
    return `Tests never touch ${value}, nor what is below it.`
  }
  return value === "/"
    ? "Opens every path to tests."
    : `Opens ${value} and what is below it, such as ${value}/a.`
}

/**
 * One line that adds rules. It says what the rule will do before it is added.
 * Several can be pasted together; those that cannot be read stay in the field.
 */
function RuleInput({
  scope,
  onChange,
  onTyping,
}: Required<Pick<ScopeRulesProps, "scope" | "onChange">> &
  Pick<ScopeRulesProps, "onTyping">) {
  const id = React.useId()
  const [kind, setKind] = React.useState<RuleKind>("INCLUDE")
  const [text, setText] = React.useState("")
  const [refused, setRefused] = React.useState<string>()

  const write = (next: string, problem?: string) => {
    setText(next)
    setRefused(problem)
    onTyping?.(next)
  }

  const add = (typed: string) => {
    let next = scope
    const left: string[] = []
    let problem: string | undefined
    for (const entry of typed.split(/[\s,]+/).filter(Boolean)) {
      const rule = readRule(kind, entry, next)
      if ("problem" in rule) {
        left.push(entry)
        problem ??= rule.problem
      } else {
        next = { ...next, [rule.list]: [...next[rule.list], rule.value] }
      }
    }
    if (next !== scope) onChange(next)
    write(left.join(" "), problem)
  }

  const entry = text.trim()
  const preview =
    entry && !/[\s,]/.test(entry) ? readRule(kind, entry, scope) : undefined

  return (
    <div
      role="group"
      aria-label="Add a rule"
      className="rounded-2xl bg-muted/50 p-3"
      onBlur={(event) => {
        // Not while moving to Include, Exclude or Add.
        if (entry && !event.currentTarget.contains(event.relatedTarget)) {
          add(text)
        }
      }}
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={0}
          aria-label="Kind of rule"
          value={kind}
          onValueChange={(next) => {
            if (!next) return
            setKind(next as RuleKind)
            setRefused(undefined)
          }}
          className="shrink-0 bg-background max-sm:w-full"
        >
          {(["INCLUDE", "EXCLUDE"] as const).map((value) => {
            const { icon: Icon, label } = KINDS[value]
            return (
              <ToggleGroupItem
                key={value}
                value={value}
                className={cn(
                  "h-10 px-3 max-sm:flex-1",
                  value === "INCLUDE"
                    ? "data-[state=on]:bg-green-500/15 data-[state=on]:text-green-700 dark:data-[state=on]:text-green-400"
                    : "data-[state=on]:bg-destructive/10 data-[state=on]:text-destructive",
                )}
              >
                <Icon /> {label}
              </ToggleGroupItem>
            )
          })}
        </ToggleGroup>
        <InputGroup className="h-10 bg-background">
          <InputGroupInput
            aria-label="Path or address"
            aria-describedby={`${id}-effect`}
            aria-invalid={!!refused}
            placeholder={
              kind === "INCLUDE" ? "/api or https://api.example.com" : "/logout"
            }
            value={text}
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
            className="font-mono text-sm"
            onChange={(event) => write(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter" || !entry) return
              // Adds the rule instead of sending the form around it.
              event.preventDefault()
              add(text)
            }}
            onPaste={(event) => {
              const pasted = event.clipboardData.getData("text").trim()
              if (!/[\s,]/.test(pasted)) return
              event.preventDefault()
              add(pasted)
            }}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton disabled={!entry} onClick={() => add(text)}>
              <Plus /> Add
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>
      <p
        id={`${id}-effect`}
        role="status"
        className={cn(
          "mt-2 px-1 text-xs wrap-anywhere text-muted-foreground",
          refused && "text-destructive",
        )}
      >
        {refused ??
          (preview && "list" in preview
            ? effectOf(preview)
            : "A path covers what is below it. An exclusion always wins. You can paste several.")}
      </p>
    </div>
  )
}
