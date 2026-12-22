import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { ScrollArea } from "@/components/ui/scroll-area"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { cn } from "@/lib/utils"

/** The panel that shows one row of a list, without leaving the list. */
export function DetailSheet({
  open,
  onOpenChange,
  onCloseAutoFocus,
  media,
  title,
  description,
  badges,
  footer,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCloseAutoFocus?: (event: Event) => void
  /** An avatar or an icon. */
  media: React.ReactNode
  title: React.ReactNode
  description: React.ReactNode
  badges?: React.ReactNode
  footer?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <SheetHeader className="border-b bg-muted/25 pr-14">
          <div className="flex items-start gap-4">
            {media}
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-xl break-words">{title}</SheetTitle>
              <SheetDescription className="mt-1 break-words">
                {description}
              </SheetDescription>
              {badges ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {badges}
                </div>
              ) : null}
            </div>
          </div>
        </SheetHeader>
        {/* Radix lays the content out as a table, which would let it overflow. */}
        <ScrollArea className="min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]>div]:block!">
          <div className="space-y-4 p-6">{children}</div>
        </ScrollArea>
        {footer ? (
          <SheetFooter className="flex-row flex-wrap border-t bg-background p-4">
            {footer}
          </SheetFooter>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

export function DetailIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-border [&_svg]:size-6">
      {children}
    </span>
  )
}

export function DetailSection({
  title,
  description,
  children,
}: {
  title: React.ReactNode
  description?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description ? <CardDescription>{description}</CardDescription> : null}
      </CardHeader>
      <CardContent>
        <dl className="grid gap-3 sm:grid-cols-2">{children}</dl>
      </CardContent>
    </Card>
  )
}

export function DetailField({
  label,
  children,
  mono,
  wide,
}: {
  label: string
  /** Nothing: a dash. */
  children: React.ReactNode
  mono?: boolean
  /** Takes the whole line. */
  wide?: boolean
}) {
  return (
    <div
      className={cn(
        "min-w-0 rounded-2xl border bg-muted/25 px-3 py-2",
        wide && "sm:col-span-2",
      )}
    >
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "mt-1 text-sm font-medium break-words",
          mono && "font-mono text-xs break-all",
        )}
      >
        {children || "—"}
      </dd>
    </div>
  )
}
