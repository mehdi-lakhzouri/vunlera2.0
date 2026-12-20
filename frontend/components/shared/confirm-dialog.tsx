"use client"

import * as React from "react"

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

export interface Confirmation {
  title: string
  description: React.ReactNode
  confirmLabel: string
  destructive?: boolean
  onConfirm: () => void
}

/**
 * Asks before an action that is hard to undo.
 *
 * `const [dialog, confirm] = useConfirm()`, then `confirm({ … })` from any button
 * and `{dialog}` once in the page.
 */
export function useConfirm() {
  const [open, setOpen] = React.useState(false)
  // Kept while the dialog closes, so that its text does not vanish first.
  const [request, setRequest] = React.useState<Confirmation>()

  const confirm = React.useCallback((next: Confirmation) => {
    setRequest(next)
    setOpen(true)
  }, [])

  const dialog = (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{request?.title}</AlertDialogTitle>
          <AlertDialogDescription>{request?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant={request?.destructive ? "destructive" : "default"}
            onClick={request?.onConfirm}
          >
            {request?.confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )

  return [dialog, confirm] as const
}
