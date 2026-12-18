"use client"

import * as React from "react"
import { Moon, Sun } from "lucide-react"
import { useTheme } from "@/components/theme-provider"
import { Switch } from "@/components/ui/switch"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"

export function LoginThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme()
  const toggleRef = React.useRef<HTMLDivElement>(null)
  const isDark = resolvedTheme === "dark"

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          ref={toggleRef}
          className="inline-flex h-10 items-center gap-2 rounded-full border border-border/70 bg-card/80 px-3 text-sm font-medium text-muted-foreground shadow-sm backdrop-blur"
        >
          <Sun className="size-4 text-amber-500 dark:text-muted-foreground" />
          <Switch
            checked={isDark}
            onCheckedChange={(checked) =>
              setTheme(checked ? "dark" : "light", toggleRef.current ?? undefined)
            }
            aria-label={`Switch to ${isDark ? "light" : "dark"} mode`}
          />
          <Moon className="size-4 text-muted-foreground dark:text-sky-300" />
          <span className="sr-only">Toggle theme</span>
        </div>
      </TooltipTrigger>
      <TooltipContent>Switch to {isDark ? "light" : "dark"} mode</TooltipContent>
    </Tooltip>
  )
}
