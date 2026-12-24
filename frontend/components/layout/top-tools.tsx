"use client"

import {
  ChevronDown,
  Compass,
  Moon,
  PanelLeft,
  PanelTop,
  Search,
  Sun,
} from "lucide-react"

import { NotificationBell } from "@/components/layout/notification-bell"
import { UserMenu } from "@/components/layout/user-menu"
import { UserAvatar } from "@/components/shared/user-avatar"
import { useTheme } from "@/components/theme-provider"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { NAV_SWITCH_ID, navPart, useNavLayout } from "@/hooks/use-nav-layout"
import { useSession } from "@/lib/auth/session"
import { useTour } from "@/lib/tour/tour-context"
import { cn } from "@/lib/utils"

/** On the right of the top bar, in both layouts. */
export function TopTools({
  compact = false,
  onSearch,
}: {
  /** Leaves its width to the menu. */
  compact?: boolean
  onSearch: () => void
}) {
  const { user } = useSession()
  const { resolvedTheme, setTheme } = useTheme()
  const { start: startTour } = useTour()

  return (
    <div {...navPart("tools")} className="ml-auto flex shrink-0 items-center gap-1">
      <Button
        variant="outline"
        size="sm"
        aria-label="Search or run a command"
        aria-keyshortcuts="Control+K Meta+K"
        onClick={onSearch}
        className={cn(
          "mr-1 text-muted-foreground",
          compact
            ? "2xl:w-56 2xl:justify-start"
            : "lg:w-56 lg:justify-start",
        )}
      >
        <Search data-icon="inline-start" />
        <span className={cn("hidden", compact ? "2xl:inline" : "lg:inline")}>
          Search…
        </span>
        <KbdGroup
          className={cn(
            "ml-auto hidden",
            compact ? "2xl:inline-flex" : "lg:inline-flex",
          )}
        >
          <Kbd>Ctrl</Kbd>
          <Kbd>K</Kbd>
        </KbdGroup>
      </Button>

      <NavLayoutSwitch />

      <Button
        variant="ghost"
        size="icon"
        aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
        onClick={(event) =>
          setTheme(resolvedTheme === "dark" ? "light" : "dark", event)
        }
        className="text-muted-foreground"
      >
        {resolvedTheme === "dark" ? (
          <Sun className="size-4" />
        ) : (
          <Moon className="size-4" />
        )}
      </Button>

      <Button
        variant="ghost"
        size="icon"
        aria-label="Replay guided tour"
        onClick={startTour}
        className="text-muted-foreground"
      >
        <Compass className="size-4" />
      </Button>

      <NotificationBell />

      {user ? (
        <UserMenu user={user} align="end">
          <Button
            variant="ghost"
            size="sm"
            aria-label="Account menu"
            className="flex items-center gap-1.5 px-2"
          >
            <UserAvatar
              name={user.name}
              className="size-6 rounded-full after:rounded-full"
            />
            <span
              className={cn(
                "hidden max-w-32 truncate text-sm font-medium",
                compact ? "xl:block" : "sm:block",
              )}
            >
              {user.name.split(" ")[0]}
            </span>
            <ChevronDown className="size-3 text-muted-foreground" />
          </Button>
        </UserMenu>
      ) : null}
    </div>
  )
}

/** Not on a phone: its menu always opens from the side. */
function NavLayoutSwitch() {
  const [layout, setLayout] = useNavLayout()
  const onTop = layout === "navbar"
  const label = onTop ? "Move the menu to the side" : "Move the menu to the top"
  return (
    <Button
      id={NAV_SWITCH_ID}
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={() => setLayout(onTop ? "sidebar" : "navbar")}
      className="hidden text-muted-foreground md:inline-flex"
    >
      {onTop ? <PanelLeft className="size-4" /> : <PanelTop className="size-4" />}
    </Button>
  )
}
