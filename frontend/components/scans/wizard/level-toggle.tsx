import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { humanize } from "@/lib/utils"

/** One level among a few. */
export const LevelToggle = <Level extends string>({
  ref,
  label,
  levels,
  value,
  nameOf = humanize,
  onChange,
}: {
  ref?: React.Ref<HTMLDivElement>
  label: string
  levels: readonly Level[]
  /** Another one than the levels: none of them is pressed. */
  value: string
  nameOf?: (level: Level) => string
  onChange: (value: Level) => void
}) => (
  <ToggleGroup
    ref={ref}
    type="single"
    variant="outline"
    spacing={0}
    aria-label={label}
    value={value}
    // Empty when the current one is pressed again.
    onValueChange={(next) => next && onChange(next as Level)}
  >
    {levels.map((level) => (
      <ToggleGroupItem key={level} value={level} className="px-4">
        {nameOf(level)}
      </ToggleGroupItem>
    ))}
  </ToggleGroup>
)
