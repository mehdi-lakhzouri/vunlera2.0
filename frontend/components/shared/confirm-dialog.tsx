"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"

import { HoldButton } from "@/components/shared/hold-button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { cn, returnFocusTo } from "@/lib/utils"

export interface Confirmation {
  icon: LucideIcon
  title: string
  /** What happens next, and whether it can be undone. */
  description: string
  confirmLabel: string
  /** In red, and the button has to be held. */
  destructive?: boolean
  onConfirm: () => void
}

/**
 * Asks before an action that deserves an explanation.
 *
 * `const [dialog, confirm] = useConfirm()`, then `confirm({ … })` from any button
 * and `{dialog}` once in the page.
 */
export function useConfirm() {
  const [open, setOpen] = React.useState(false)
  // Kept while the dialog closes, so that its text does not vanish first.
  const [request, setRequest] = React.useState<
    Confirmation & { opener: Element | null }
  >()

  const confirm = React.useCallback((next: Confirmation) => {
    setRequest({ ...next, opener: document.activeElement })
    setOpen(true)
  }, [])

  const dialog = request ? (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <ConfirmContent {...request} onDone={() => setOpen(false)} />
    </AlertDialog>
  ) : null

  return [dialog, confirm] as const
}

function ConfirmContent({
  icon: Icon,
  title,
  description,
  confirmLabel,
  destructive,
  onConfirm,
  opener,
  onDone,
}: Confirmation & { opener: Element | null; onDone: () => void }) {
  return (
    <AlertDialogContent onCloseAutoFocus={returnFocusTo(opener)}>
      <AlertDialogHeader>
        <AlertDialogMedia
          className={cn(
            "size-11 *:[svg]:size-5",
            destructive && "bg-destructive/10 text-destructive"
          )}
        >
          <Icon aria-hidden="true" />
        </AlertDialogMedia>
        <AlertDialogTitle className="wrap-anywhere">{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        {destructive ? (
          <HoldButton
            label={confirmLabel}
            onHold={() => {
              onDone()
              onConfirm()
            }}
          />
        ) : (
          <AlertDialogAction onClick={onConfirm}>
            {confirmLabel}
          </AlertDialogAction>
        )}
      </AlertDialogFooter>
    </AlertDialogContent>
  )
}
