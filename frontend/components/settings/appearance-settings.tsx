"use client"

import * as React from "react"
import { CheckCircle, Monitor, Moon, Sun } from "lucide-react"

import { useTheme, type ColorScheme } from "@/components/theme-provider"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { useNavLayout, type NavLayout } from "@/hooks/use-nav-layout"
import { cn } from "@/lib/utils"

type ThemeOption = "light" | "dark" | "system"
const themeOptions: { value: ThemeOption; label: string; description: string; icon: React.ElementType }[] = [
  { value: "light", label: "Light", description: "Bright background with warm accents", icon: Sun },
  { value: "dark", label: "Dark", description: "Dark background optimized for low light", icon: Moon },
  { value: "system", label: "System", description: "Follows your OS preference automatically", icon: Monitor },
]

const colorSchemeOptions: { value: ColorScheme; label: string; description: string; swatches: string[] }[] = [
  {
    value: "default",
    label: "Neutral",
    description: "Cool gray palette — the default platform look",
    swatches: ["oklch(0.205 0 0)", "oklch(0.708 0 0)", "oklch(0.922 0 0)"],
  },
  {
    value: "amber",
    label: "Amber",
    description: "Warm amber/orange palette with cream backgrounds",
    swatches: ["oklch(0.6171 0.1375 39.0427)", "oklch(0.9818 0.0054 95.0986)", "oklch(0.9245 0.0138 92.9892)"],
  },
  {
    value: "cobalt",
    label: "Cobalt",
    description: "Deep cobalt blue with soft porcelain surfaces",
    swatches: ["#093FB4", "#FFFCFB", "#E7EEFF"],
  },
]

const navOptions: { value: NavLayout; label: string; description: string }[] = [
  {
    value: "sidebar",
    label: "Sidebar",
    description: "Vertical menu on the left. Every page stays in view.",
  },
  {
    value: "navbar",
    label: "Top navbar",
    description: "Horizontal menu across the top. More width for tables and boards.",
  },
]

/** The page in miniature. The menu itself is in colour. */
function NavPreview({ layout }: { layout: NavLayout }) {
  const onTop = layout === "navbar"
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-28 w-full gap-1.5 rounded-md border bg-sidebar p-1.5",
        onTop && "flex-col",
      )}
    >
      <div className={cn("flex gap-1.5 p-1", onTop ? "items-center" : "w-1/4 flex-col")}>
        <span className="mb-0.5 h-2 w-6 rounded-full bg-primary" />
        {[0, 1, 2, 3].map((entry) => (
          <span
            key={entry}
            className={cn(
              "h-1.5 rounded-full",
              onTop ? "w-6" : "w-full",
              entry === 0 ? "bg-primary/60" : "bg-foreground/15",
            )}
          />
        ))}
      </div>
      <div className="grid flex-1 grid-cols-3 grid-rows-[auto_1fr] gap-1.5 rounded-sm bg-background p-2 shadow-xs">
        <span className="col-span-3 h-1.5 w-1/3 rounded-full bg-foreground/20" />
        <span className="rounded-xs bg-foreground/8" />
        <span className="rounded-xs bg-foreground/8" />
        <span className="rounded-xs bg-foreground/8" />
      </div>
    </div>
  )
}

export function AppearanceSettings() {
  const { theme, setTheme, colorScheme, setColorScheme } = useTheme()
  const [navLayout, setNavLayout] = useNavLayout()

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Theme</CardTitle>
          <CardDescription>Choose how the platform looks. Switch between light and dark mode instantly.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-3">
            {themeOptions.map((opt) => {
              const Icon = opt.icon
              const isActive = theme === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={(event) => setTheme(opt.value, event)}
                  className={cn(
                    "group relative flex flex-col items-start gap-3 rounded-lg border-2 p-4 text-left transition-all hover:bg-muted/50",
                    isActive ? "border-primary bg-primary/5 shadow-sm" : "border-border"
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <div className={cn(
                      "flex size-10 items-center justify-center rounded-lg transition-colors",
                      isActive ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                    )}>
                      <Icon className="size-5" />
                    </div>
                    {isActive && (
                      <CheckCircle className="size-4 text-primary animate-scale-in" />
                    )}
                  </div>
                  <div>
                    <p className="text-sm font-semibold">{opt.label}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                  </div>
                  {isActive && (
                    <div className="absolute inset-0 rounded-lg ring-2 ring-primary/20 pointer-events-none animate-fade-in" />
                  )}
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Color Scheme</CardTitle>
          <CardDescription>Choose the accent palette used across the platform. Independent of light/dark mode.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {colorSchemeOptions.map((opt) => {
              const isActive = colorScheme === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setColorScheme(opt.value)}
                  className={cn(
                    "group relative flex items-start gap-4 rounded-lg border-2 p-4 text-left transition-all hover:bg-muted/50",
                    isActive ? "border-primary bg-primary/5 shadow-sm" : "border-border"
                  )}
                >
                  <div className="flex -space-x-2">
                    {opt.swatches.map((c, i) => (
                      <span
                        key={i}
                        className="size-8 rounded-full border-2 border-background shadow-sm"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold">{opt.label}</p>
                      {isActive && <CheckCircle className="size-4 text-primary animate-scale-in" />}
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{opt.description}</p>
                  </div>
                  {isActive && (
                    <div className="absolute inset-0 rounded-lg ring-2 ring-primary/20 pointer-events-none animate-fade-in" />
                  )}
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Navigation</CardTitle>
          <CardDescription>
            Choose where the menu is. On a phone, it always opens from the side.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            {navOptions.map(({ value, label, description }) => {
              const isActive = navLayout === value
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setNavLayout(value)}
                  className={cn(
                    "group relative flex flex-col items-start gap-3 rounded-lg border-2 p-4 text-left transition-all hover:bg-muted/50",
                    isActive ? "border-primary bg-primary/5 shadow-sm" : "border-border"
                  )}
                >
                  <NavPreview layout={value} />
                  <div className="w-full">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold">{label}</p>
                      {isActive && <CheckCircle className="size-4 text-primary animate-scale-in" />}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
                  </div>
                  {isActive && (
                    <div className="absolute inset-0 rounded-lg ring-2 ring-primary/20 pointer-events-none animate-fade-in" />
                  )}
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </>
  )
}
