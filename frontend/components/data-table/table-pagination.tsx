import * as React from "react"
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react"

import type { ListState } from "@/components/data-table/use-list-state"
import { Button } from "@/components/ui/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"

export function TablePagination({
  list,
  total,
  selected = 0,
  sizes = [10, 25, 50],
}: {
  list: ListState
  /** Every match, on all pages. */
  total: number
  selected?: number
  sizes?: number[]
}) {
  const { page, setPage, limit, setLimit } = list
  const last = Math.max(1, Math.ceil(total / limit))

  // Everything on the last page was deleted: show the one before.
  React.useEffect(() => {
    if (total > 0 && page > last) setPage(last)
  }, [total, page, last, setPage])

  const steps = [
    { label: "First page", icon: ChevronsLeft, to: 1, disabled: page <= 1 },
    { label: "Previous page", icon: ChevronLeft, to: page - 1, disabled: page <= 1 },
    { label: "Next page", icon: ChevronRight, to: page + 1, disabled: page >= last },
    { label: "Last page", icon: ChevronsRight, to: last, disabled: page >= last },
  ]

  return (
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p className="text-sm text-muted-foreground" role="status">
        {selected > 0 ? `${selected} selected of ` : null}
        {total} {total === 1 ? "result" : "results"}
      </p>
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <span aria-hidden className="max-sm:hidden">
            Rows:
          </span>
          <Select
            value={String(limit)}
            onValueChange={(value) => setLimit(Number(value))}
          >
            <SelectTrigger className="h-8 w-18" aria-label="Rows per page">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sizes.map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <span>
          Page {page} of {last}
        </span>
        <nav aria-label="Pagination" className="flex items-center gap-1">
          {steps.map(({ label, icon: Icon, to, disabled }) => (
            <Button
              key={label}
              variant="outline"
              size="icon-sm"
              aria-label={label}
              disabled={disabled}
              onClick={() => setPage(to)}
            >
              <Icon className="size-4" />
            </Button>
          ))}
        </nav>
      </div>
    </div>
  )
}
