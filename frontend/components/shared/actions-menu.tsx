"use client"

import * as React from "react"
import { flushSync } from "react-dom"
import { Delete, MoreHorizontal, type LucideIcon } from "lucide-react"

import {
  HOLDING_COLOR,
  holdLabel,
  HoldProgress,
} from "@/components/shared/hold-button"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useHold } from "@/hooks/use-hold"
import { cn } from "@/lib/utils"

/** Backspace does the same: some keyboards have no Delete key. */
const DELETE_KEY = "Delete"

/** As in a `HoldButton`, over the colours of the destructive item. */
const HOLDING_TEXT_IN_MENU =
  "data-[variant=destructive]:text-(--holding) data-[variant=destructive]:focus:text-(--holding) data-[variant=destructive]:*:[svg]:text-(--holding)"

export interface Action {
  label: string
  icon: LucideIcon
  /** A letter, or "Delete". Works while the menu is open. */
  shortcut: string
  destructive?: boolean
  onSelect: () => void
  /**
   * Holding the item does this at once. A click does nothing, and `onSelect`
   * is left to assistive technology, which cannot hold.
   */
  onHold?: () => void
}

/** What can be done with one resource: the same menu in its row and its panel. */
export function ActionsMenu({
  label,
  actions,
  children,
}: {
  /** Names the resource, for screen readers. */
  label: string
  actions: Action[]
  /** The trigger. Three dots by default. */
  children?: React.ReactNode
}) {
  const [open, setOpen] = React.useState(false)
  const trigger = React.useRef<HTMLButtonElement>(null)
  const heldItem = React.useRef<HTMLDivElement>(null)

  /**
   * A dialog gives the focus back to where it was when it opened: the trigger
   * has to have it before, not an item that is about to disappear.
   */
  const closeThen = (run: () => void) => {
    flushSync(() => setOpen(false))
    trigger.current?.focus()
    run()
  }

  // One at most: the last of the menu.
  const held = actions.find(({ onHold }) => onHold)
  const hold = useHold(() => closeThen(() => held?.onHold?.()))

  if (actions.length === 0) return null
  const firstDestructive = actions.findIndex(({ destructive }) => destructive)

  function runShortcut(event: React.KeyboardEvent) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const key = event.key === "Backspace" ? DELETE_KEY : event.key
    const action = actions.find(
      ({ shortcut }) => shortcut.toLowerCase() === key.toLowerCase()
    )
    if (!action) return
    // Instead of looking for an item that starts with this letter.
    event.preventDefault()
    if (event.repeat) return
    if (action === held) {
      heldItem.current?.focus()
      hold.start(event.key)
    } else {
      closeThen(action.onSelect)
    }
  }

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        hold.cancel()
        setOpen(next)
      }}
    >
      <DropdownMenuTrigger ref={trigger} asChild>
        {children ?? (
          <Button variant="ghost" size="icon-sm" aria-label={label}>
            <MoreHorizontal className="size-4" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        loop
        className="w-auto min-w-52"
        onKeyDown={runShortcut}
        onKeyUp={hold.cancel}
        onCloseAutoFocus={(event) => {
          // The trigger or a dialog already has it.
          if (document.activeElement !== document.body) event.preventDefault()
        }}
      >
        {actions.map((action, index) => {
          const { label, icon: Icon, shortcut, destructive } = action
          const isHeld = action === held
          return (
            <React.Fragment key={label}>
              {index > 0 && index === firstDestructive ? (
                <DropdownMenuSeparator />
              ) : null}
              <DropdownMenuItem
                variant={destructive ? "destructive" : "default"}
                aria-keyshortcuts={shortcut}
                {...(isHeld
                  ? {
                      ...hold.handlers,
                      ref: heldItem,
                      textValue: label,
                      "aria-label": holdLabel(label),
                      className: cn(
                        "isolate touch-manipulation overflow-hidden focus:bg-destructive/10",
                        HOLDING_COLOR,
                        hold.holding && HOLDING_TEXT_IN_MENU
                      ),
                      onClick: (event) => {
                        // Pressed without a pointer: the menu closes and asks.
                        if (event.detail > 0) event.preventDefault()
                      },
                    }
                  : null)}
                onSelect={() => closeThen(action.onSelect)}
              >
                {isHeld ? <HoldProgress holding={hold.holding} /> : null}
                <Icon className="size-4" />
                {isHeld ? <HeldLabel label={label} /> : label}
                <Shortcut value={shortcut} />
              </DropdownMenuItem>
            </React.Fragment>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Says how it works once the item is reached, or at once on a touch screen. */
function HeldLabel({ label }: { label: string }) {
  return (
    <span className="grid *:col-start-1 *:row-start-1 *:transition *:duration-150 motion-reduce:*:transition-none">
      <span className="group-focus/dropdown-menu-item:-translate-y-1 group-focus/dropdown-menu-item:opacity-0 pointer-coarse:opacity-0">
        {label}
      </span>
      <span className="translate-y-1 opacity-0 group-focus/dropdown-menu-item:translate-y-0 group-focus/dropdown-menu-item:opacity-100 pointer-coarse:translate-y-0 pointer-coarse:opacity-100">
        {holdLabel(label)}
      </span>
    </span>
  )
}

/** Hidden from a touch screen, which has no keyboard. */
function Shortcut({ value }: { value: string }) {
  return (
    <DropdownMenuShortcut
      aria-hidden="true"
      className="pl-6 tracking-normal pointer-coarse:hidden"
    >
      {value === DELETE_KEY ? <Delete className="size-3.5" /> : value}
    </DropdownMenuShortcut>
  )
}
