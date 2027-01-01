"use client"

import * as React from "react"
import { FileText, type LucideIcon, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import { cn } from "@/lib/utils"

/** One file, dropped anywhere on the page or chosen. */
export function FileDrop({
  file,
  onFile,
  title,
  hint,
  icon,
  disabled = false,
  children,
  ref,
  className,
  ...input
}: {
  /** One that the API already holds has a name only. */
  file: Pick<File, "name"> | null
  onFile: (file: File | null) => void
  /** What to drop, such as "the report". */
  title: string
  hint: string
  icon?: LucideIcon
  /** What is known of the file, once there is one. */
  children?: React.ReactNode
} & Omit<React.ComponentProps<"input">, "type" | "value" | "onChange" | "title">) {
  const field = React.useRef<HTMLInputElement>(null)
  React.useImperativeHandle(ref, () => field.current!)
  const [tooMany, setTooMany] = React.useState(false)
  const dragging = useDroppedFiles((files) => {
    if (disabled || files.length === 0) return
    setTooMany(files.length > 1)
    if (files.length === 1) onFile(files[0])
  })
  const asks = !file || dragging

  return (
    <div className={cn("relative", className)}>
      {/* Always there, so that the keyboard also replaces a file. */}
      <input
        {...input}
        ref={field}
        type="file"
        disabled={disabled}
        className="peer sr-only"
        onChange={({ target }) => {
          setTooMany(false)
          if (target.files?.[0]) onFile(target.files[0])
          // The same file can be chosen again, once it is corrected.
          target.value = ""
        }}
      />
      {asks ? (
        <label
          htmlFor={input.id}
          data-dragging={dragging}
          className="group/drop flex cursor-pointer flex-col items-center gap-4 rounded-3xl border border-dashed border-foreground/20 bg-muted/30 px-6 pt-7 pb-6 text-center transition-[border-color,background-color,box-shadow,scale] duration-200 ease-out peer-focus-visible:border-ring peer-focus-visible:ring-3 peer-focus-visible:ring-ring/30 peer-disabled:pointer-events-none peer-disabled:opacity-50 peer-aria-invalid:border-destructive/60 hover:border-primary/50 hover:bg-primary/5 data-[dragging=true]:scale-[1.015] data-[dragging=true]:border-solid data-[dragging=true]:border-primary data-[dragging=true]:bg-primary/10 data-[dragging=true]:ring-4 data-[dragging=true]:ring-primary/15 motion-reduce:transition-none motion-reduce:data-[dragging=true]:scale-100"
        >
          <Sheets icon={icon} />
          <span className="flex flex-col gap-1">
            <span className="text-sm font-medium text-foreground">
              {dragging ? (
                file ? (
                  "Drop it to replace the other one"
                ) : (
                  "Drop it anywhere"
                )
              ) : (
                <>
                  <span className="pointer-coarse:hidden">
                    Drop {title} here, or{" "}
                    <span className="text-primary underline decoration-primary/30 underline-offset-4 transition-colors group-hover/drop:decoration-primary">
                      browse your files
                    </span>
                  </span>
                  <span className="hidden text-primary pointer-coarse:inline">
                    Choose {title}
                  </span>
                </>
              )}
            </span>
            <span
              className={cn(
                "text-xs text-muted-foreground",
                tooMany && !dragging && "text-destructive",
              )}
            >
              {tooMany && !dragging ? "One file at a time." : hint}
            </span>
          </span>
        </label>
      ) : (
        <Item
          variant="outline"
          role="status"
          className="animate-in rounded-3xl bg-muted/30 duration-300 ease-out fade-in-0 zoom-in-95 peer-focus-visible:border-ring peer-focus-visible:ring-3 peer-focus-visible:ring-ring/30 peer-aria-invalid:border-destructive/60 motion-reduce:animate-none"
        >
          <ItemMedia className="size-11 rounded-2xl bg-primary/10 text-primary">
            <Icon icon={icon} />
          </ItemMedia>
          <ItemContent className="min-w-0">
            <ItemTitle className="block w-full truncate" title={file.name}>
              {file.name}
            </ItemTitle>
            {children}
          </ItemContent>
          <ItemActions className="self-start">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${file.name}`}
              disabled={disabled}
              onClick={() => {
                onFile(null)
                field.current?.focus()
              }}
            >
              <X />
            </Button>
          </ItemActions>
        </Item>
      )}
    </div>
  )
}

const Icon = ({ icon: Shape = FileText }: { icon?: LucideIcon }) => (
  <Shape aria-hidden="true" className="size-5" strokeWidth={1.75} />
)

const SHEET =
  "absolute inset-x-3 inset-y-0 rounded-xl border bg-card shadow-sm transition-[rotate,translate,opacity] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none"

/** A pile of sheets that opens to take one more. */
const Sheets = ({ icon }: { icon?: LucideIcon }) => (
  <span aria-hidden="true" className="relative block h-14 w-17">
    <span
      className={cn(
        SHEET,
        "-rotate-6 opacity-70 group-hover/drop:-translate-x-1.5 group-hover/drop:-rotate-10 group-data-[dragging=true]/drop:-translate-x-4 group-data-[dragging=true]/drop:translate-y-1 group-data-[dragging=true]/drop:-rotate-18",
      )}
    />
    <span
      className={cn(
        SHEET,
        "rotate-6 opacity-70 group-hover/drop:translate-x-1.5 group-hover/drop:rotate-10 group-data-[dragging=true]/drop:translate-x-4 group-data-[dragging=true]/drop:translate-y-1 group-data-[dragging=true]/drop:rotate-18",
      )}
    />
    <span
      className={cn(
        SHEET,
        "flex items-center justify-center text-primary shadow-md group-hover/drop:-translate-y-0.5 group-data-[dragging=true]/drop:-translate-y-2",
      )}
    >
      <Icon icon={icon} />
    </span>
  </span>
)

/**
 * Takes the files dropped anywhere on the page, which the browser would otherwise open
 * in place of the application. Tells whether some are being dragged over it.
 */
function useDroppedFiles(onDrop: (files: FileList) => void) {
  const [dragging, setDragging] = React.useState(false)
  const drop = React.useEffectEvent(onDrop)
  React.useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    // Entering an element comes before leaving the one around it.
    let entered = 0
    const listen = (
      type: "dragenter" | "dragover" | "dragleave" | "drop",
      handle: (files: DataTransfer) => void,
    ) =>
      window.addEventListener(
        type,
        (event) => {
          if (!event.dataTransfer?.types.includes("Files")) return
          event.preventDefault()
          handle(event.dataTransfer)
        },
        { signal },
      )
    listen("dragenter", () => {
      entered += 1
      setDragging(true)
    })
    listen("dragover", (data) => {
      data.dropEffect = "copy"
    })
    listen("dragleave", () => {
      entered -= 1
      if (entered <= 0) setDragging(false)
    })
    listen("drop", ({ files }) => {
      entered = 0
      setDragging(false)
      drop(files)
    })
    return () => controller.abort()
  }, [])
  return dragging
}
