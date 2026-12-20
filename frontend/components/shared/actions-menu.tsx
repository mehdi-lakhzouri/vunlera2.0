import { MoreHorizontal, type LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

export interface Action {
  label: string
  icon: LucideIcon
  destructive?: boolean
  onSelect: () => void
}

/** What can be done with one resource: the same menu in its row and its panel. */
export function ActionsMenu({
  label,
  actions,
  children,
}: {
  /** Names the resource, for screen readers. */
  label: string
  actions: Action[]
  /** The trigger. Three dots by default. */
  children?: React.ReactNode
}) {
  if (actions.length === 0) return null
  const firstDestructive = actions.findIndex(({ destructive }) => destructive)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {children ?? (
          <Button variant="ghost" size="icon-sm" aria-label={label}>
            <MoreHorizontal className="size-4" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-48">
        {actions.map(({ label, icon: Icon, destructive, onSelect }, index) => (
          <div key={label} role="none">
            {index > 0 && index === firstDestructive ? (
              <DropdownMenuSeparator />
            ) : null}
            <DropdownMenuItem
              variant={destructive ? "destructive" : "default"}
              onSelect={onSelect}
            >
              <Icon className="size-4" /> {label}
            </DropdownMenuItem>
          </div>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
