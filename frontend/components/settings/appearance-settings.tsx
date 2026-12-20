"use client"

import * as React from "react"
import { CheckCircle, Monitor, Moon, Sun } from "lucide-react"

import { useTheme, type ColorScheme } from "@/components/theme-provider"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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

export function AppearanceSettings() {
  const { theme, setTheme, colorScheme, setColorScheme } = useTheme()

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
    </>
  )
}
