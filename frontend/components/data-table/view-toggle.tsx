import { LayoutGrid, Table2, type LucideIcon } from "lucide-react"

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

export type View = "table" | "cards"

interface Choice<Value extends string> {
  value: Value
  label: string
  icon: LucideIcon
}

const VIEWS: Choice<View>[] = [
  { value: "table", label: "Table", icon: Table2 },
  { value: "cards", label: "Cards", icon: LayoutGrid },
]

/** The same list, as a table, as cards, or in a way that only suits that list. */
export function ViewToggle<Value extends string>({
  value,
  onChange,
  extra,
}: {
  value: Value
  onChange: (view: Value) => void
  /** With it, the names are written: its icon alone would say little. */
  extra?: Choice<NoInfer<Value>>
}) {
  const choices: Choice<string>[] = extra ? [...VIEWS, extra] : VIEWS
  return (
    <ToggleGroup
      type="single"
      value={value}
      // Empty when the current view is pressed again.
      onValueChange={(next) => next && onChange(next as Value)}
      variant="outline"
      size="sm"
      spacing={0}
      aria-label="View"
    >
      {choices.map(({ value, label, icon: Icon }) => (
        <ToggleGroupItem key={value} value={value} aria-label={label}>
          <Icon className="size-4" />
          {extra ? <span className="max-sm:sr-only">{label}</span> : null}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
