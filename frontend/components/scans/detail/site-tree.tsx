"use client"

import * as React from "react"
import { ChevronRight, FileText, Folder, Globe } from "lucide-react"

import { LoadError } from "@/components/shared/load-error"
import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { Skeleton } from "@/components/ui/skeleton"
import type { Scan, ScanSiteNode } from "@/lib/api/models"
import { useScanSiteTree } from "@/lib/api/scans"
import { cn } from "@/lib/utils"

interface Props {
  scan: Scan
  /** The path that the list is narrowed to. */
  selected: string
  onSelect: (path: string) => void
}

/** The sites, then what is under them. Each level is only read once opened. */
export const SiteTree = (props: Props) => (
  <nav aria-label="Site tree">
    <Level {...props} />
  </nav>
)

function Level({ parent, ...props }: Props & { parent?: string }) {
  const { data, error, refetch } = useScanSiteTree(props.scan, parent)
  if (error && !data) {
    return <LoadError error={error} onRetry={() => void refetch()} />
  }
  if (!data) {
    return (
      <div className="flex flex-col gap-1.5" aria-busy="true">
        <Skeleton className="h-7 rounded-xl" />
        <Skeleton className="h-7 w-2/3 rounded-xl" />
      </div>
    )
  }
  return (
    <ul className={cn("flex flex-col gap-0.5", parent && "ml-3.5 border-l pl-1.5")}>
      {data.map((node) => (
        <Node key={node.path} node={node} isSite={!parent} {...props} />
      ))}
    </ul>
  )
}

function Node({
  node,
  isSite,
  ...props
}: Props & { node: ScanSiteNode; isSite: boolean }) {
  // An application often has one site: what it holds is what one looks for.
  const [open, setOpen] = React.useState(isSite)
  const { name, path, resources, hasChildren } = node
  const { selected, onSelect } = props
  const current = selected === path
  const Icon = isSite ? Globe : hasChildren ? Folder : FileText

  return (
    <li>
      <Collapsible open={open && hasChildren} onOpenChange={setOpen}>
        <div className="flex items-center gap-0.5">
          {hasChildren ? (
            <CollapsibleTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`${open ? "Close" : "Open"} ${name}`}
              >
                <ChevronRight
                  className={cn(
                    "motion-safe:transition-transform",
                    open && "rotate-90",
                  )}
                />
              </Button>
            </CollapsibleTrigger>
          ) : (
            <span aria-hidden="true" className="size-6 shrink-0" />
          )}
          <Button
            variant={current ? "secondary" : "ghost"}
            size="sm"
            aria-pressed={current}
            aria-label={`Only list ${path}`}
            title={path}
            onClick={() => onSelect(current ? "" : path)}
            className="h-7 min-w-0 flex-1 justify-start gap-1.5 px-1.5 font-normal"
          >
            <Icon className="text-muted-foreground" />
            <span className="truncate font-mono text-xs">{name}</span>
            <span className="ml-auto pl-2 text-xs text-muted-foreground tabular-nums">
              {resources}
            </span>
          </Button>
        </div>
        <CollapsibleContent className="pt-0.5">
          {open && hasChildren ? <Level {...props} parent={path} /> : null}
        </CollapsibleContent>
      </Collapsible>
    </li>
  )
}
