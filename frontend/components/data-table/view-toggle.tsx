import { LayoutGrid, Table2 } from "lucide-react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export type View = "table" | "cards"

/** The same list, as a table or as cards. */
export function ViewToggle({
  value,
  onChange,
}: {
  value: View
  onChange: (view: View) => void
}) {
  return (
    <ToggleGroup
      type="single"
      value={value}
      // Empty when the current view is pressed again.
      onValueChange={(next) => next && onChange(next as View)}
      variant="outline"
      size="sm"
      spacing={0}
      aria-label="View"
    >
      <ToggleGroupItem value="table" aria-label="Table">
        <Table2 className="size-4" />
      </ToggleGroupItem>
      <ToggleGroupItem value="cards" aria-label="Cards">
        <LayoutGrid className="size-4" />
      </ToggleGroupItem>
    </ToggleGroup>
  )
}
