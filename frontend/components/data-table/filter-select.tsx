import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { humanize } from "@/lib/utils"

const ALL = "all"

/** Narrows a list to one value, or to none: `undefined` lists everything. */
export function FilterSelect<Value extends string>({
  label,
  all,
  options,
  value,
  onChange,
  format = humanize,
}: {
  label: string
  /** The entry that removes the filter: "All roles". */
  all: string
  options: readonly Value[]
  value: Value | undefined
  onChange: (value: Value | undefined) => void
  format?: (value: Value) => string
}) {
  return (
    <Select
      value={value ?? ALL}
      onValueChange={(next) =>
        onChange(next === ALL ? undefined : (next as Value))
      }
    >
      <SelectTrigger aria-label={label} className="h-9 w-auto min-w-32">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>{all}</SelectItem>
        {options.map((option) => (
          <SelectItem key={option} value={option}>
            {format(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
