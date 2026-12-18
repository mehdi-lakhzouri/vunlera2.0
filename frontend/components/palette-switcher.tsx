"use client"

import * as React from "react"
import { Check, Palette } from "lucide-react"

import { cn } from "@/lib/utils"
import { useTheme, type ColorScheme } from "@/components/theme-provider"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"

/**
 * Colour-scheme picker, shared by the landing nav and the public auth pages so
 * the three palettes are declared in exactly one place. Each swatch is the
 * `--primary` that scheme resolves to in `globals.css`.
 */
const PALETTES: { value: ColorScheme; label: string; swatch: string }[] = [
  { value: "amber", label: "Ember", swatch: "oklch(0.6171 0.1375 39.0427)" },
  { value: "cobalt", label: "Cobalt", swatch: "#093fb4" },
  { value: "default", label: "Graphite", swatch: "oklch(0.35 0 0)" },
]

export function PaletteSwitcher({ className }: { className?: string }) {
  const { colorScheme, setColorScheme } = useTheme()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Change colour scheme"
        className={cn(
          "inline-flex items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none",
          className,
        )}
      >
        <Palette className="size-4" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuLabel>Colour scheme</DropdownMenuLabel>
        {PALETTES.map((palette) => {
          const isActive = colorScheme === palette.value
          return (
            <DropdownMenuItem
              key={palette.value}
              onSelect={() => setColorScheme(palette.value)}
              className={cn(isActive && "bg-muted")}
            >
              <span
                aria-hidden
                className="size-3 rounded-full ring-1 ring-foreground/15"
                style={{ background: palette.swatch }}
              />
              {palette.label}
              {isActive ? <Check className="ml-auto size-3.5" /> : null}
            </DropdownMenuItem>
          )
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
