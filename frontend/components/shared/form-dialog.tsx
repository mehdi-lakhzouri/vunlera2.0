import * as React from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { FieldGroup } from "@/components/ui/field"
import { cn, returnFocusTo } from "@/lib/utils"

/**
 * An open dialog around one form. Mount it with the form it belongs to: closing
 * unmounts both, so that the next opening starts from fresh values.
 */
export function FormDialog({
  title,
  description,
  onSubmit,
  onCancel,
  back,
  submit,
  className,
  children,
}: {
  title: string
  description: string
  onSubmit: React.FormEventHandler
  onCancel: () => void
  /** Returns to the previous step, for a form that has several. */
  back?: React.ReactNode
  /** The button that sends the form. */
  submit: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  // Read before a field of the form takes the focus.
  const [opener] = React.useState(() => document.activeElement)
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent
        onCloseAutoFocus={returnFocusTo(opener)}
        className={cn("max-h-[calc(100dvh-2rem)] overflow-y-auto", className)}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          // Dialogs opened from a panel bubble through the React tree.
          onSubmit={(event) => {
            event.stopPropagation()
            onSubmit(event)
          }}
        >
          <FieldGroup>{children}</FieldGroup>
          <DialogFooter className="mt-6">
            {back ? <div className="grid sm:mr-auto">{back}</div> : null}
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            {submit}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
