import { Search, X } from "lucide-react"

import type { ListState } from "@/components/data-table/use-list-state"
import { Button } from "@/components/ui/button"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group"

/** Search box and filters of a list, above a table or cards. */
export function ListToolbar({
  list,
  searchLabel,
  filters,
  children,
}: {
  list: ListState
  /** Omit when the API cannot search this list. */
  searchLabel?: string
  filters?: React.ReactNode
  /** On the right. */
  children?: React.ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {searchLabel ? (
        <InputGroup className="h-9 min-w-52 flex-1 sm:max-w-sm">
          <InputGroupAddon>
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            aria-label={searchLabel}
            placeholder={`${searchLabel}…`}
            value={list.search}
            maxLength={100}
            onChange={(event) => list.setSearch(event.target.value)}
          />
        </InputGroup>
      ) : null}
      {filters}
      {list.isFiltered ? (
        <Button variant="ghost" size="sm" className="h-9" onClick={list.reset}>
          <X className="size-4" /> Clear
        </Button>
      ) : null}
      {children ? (
        <div className="ml-auto flex items-center gap-2">{children}</div>
      ) : null}
    </div>
  )
}
