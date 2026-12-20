"use client"

import * as React from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Lock, CheckCircle, Sun, Moon, Monitor, Palette } from "lucide-react"
import { toast } from "sonner"
import { useTheme, type ColorScheme } from "@/components/theme-provider"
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

export default function SettingsPage() {
  const { theme, setTheme, colorScheme, setColorScheme } = useTheme()
  const [sessionTimeout, setSessionTimeout] = React.useState([60])
  const [lockoutAttempts, setLockoutAttempts] = React.useState([5])
  const [mfaRequired, setMfaRequired] = React.useState(false)

  return (
    <div className="space-y-6">
      <div className="animate-fade-in-down">
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground mt-0.5">Platform configuration and security policies</p>
      </div>

      <Tabs defaultValue="appearance" className="animate-fade-in-up">
        <TabsList className="flex-wrap h-auto gap-1">
          <TabsTrigger value="appearance"><Palette className="size-3.5 mr-1" />Appearance</TabsTrigger>
          <TabsTrigger value="security"><Lock className="size-3.5 mr-1" />Security</TabsTrigger>
        </TabsList>

        <TabsContent value="appearance" className="space-y-4 mt-4">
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

        </TabsContent>

        <TabsContent value="security" className="space-y-4 mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Authentication Policies</CardTitle>
              <CardDescription>Configure login and session security requirements</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <Label>Require MFA for All Users</Label>
                  <p className="text-xs text-muted-foreground mt-0.5">Force two-factor authentication for all platform users</p>
                </div>
                <Switch checked={mfaRequired} onCheckedChange={setMfaRequired} />
              </div>
              <Separator />
              <div className="space-y-2">
                <Label>Session Timeout: <span className="font-bold">{sessionTimeout[0]} minutes</span></Label>
                <Slider min={15} max={480} step={15} value={sessionTimeout} onValueChange={setSessionTimeout} className="w-full" />
                <p className="text-xs text-muted-foreground">15 min – 8 hours</p>
              </div>
              <Separator />
              <div className="space-y-2">
                <Label>Account Lockout After: <span className="font-bold">{lockoutAttempts[0]} failed attempts</span></Label>
                <Slider min={3} max={10} step={1} value={lockoutAttempts} onValueChange={setLockoutAttempts} className="w-full" />
              </div>
              <Separator />
              <div className="space-y-1.5">
                <Label>Allowed Email Domains</Label>
                <Input placeholder="corp.com, example.org" defaultValue="corp.com" />
              </div>
              <Button onClick={() => toast.success("Security settings saved")}><CheckCircle className="size-4" />Save Settings</Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
