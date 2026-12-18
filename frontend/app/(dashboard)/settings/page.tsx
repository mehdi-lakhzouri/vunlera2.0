"use client"

import * as React from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Switch } from "@/components/ui/switch"
import { Label } from "@/components/ui/label"
import { Slider } from "@/components/ui/slider"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Separator } from "@/components/ui/separator"
import { Lock, CheckCircle, Settings, Sun, Moon, Monitor, Palette, Bot, Loader2, XCircle } from "lucide-react"
import { toast } from "sonner"
import { useTheme, type ColorScheme } from "@/components/theme-provider"
import { cn } from "@/lib/utils"
import { systemSettingsApi } from "@/lib/api/endpoints"
import type { SystemSettings } from "@/lib/api/types"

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
          <TabsTrigger value="ai"><Bot className="size-3.5 mr-1" />AI &amp; Scanning</TabsTrigger>
          <TabsTrigger value="integrations"><Settings className="size-3.5 mr-1" />Integrations</TabsTrigger>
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

        <TabsContent value="ai" className="space-y-4 mt-4">
          <AiScanningSettings />
        </TabsContent>

        <TabsContent value="integrations" className="space-y-4 mt-4">
          <ZapIntegrationSettings />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/**
 * The post-scan AI toggle. When on, a completed scan automatically schedules AI
 * analysis of its findings; when off, scans still run and import findings, but
 * nothing is investigated until it is turned back on (or a run is triggered by
 * hand). The value is read live by the AI dispatcher, so the switch takes effect
 * on the next scan without a redeploy.
 */
function AiScanningSettings() {
  const [settings, setSettings] = React.useState<SystemSettings | null>(null)
  const [saving, setSaving] = React.useState(false)

  React.useEffect(() => {
    systemSettingsApi
      .get()
      .then((r) => setSettings(r.data))
      .catch(() => toast.error("Could not load settings"))
  }, [])

  const enabled = settings?.ai.autoAnalysisAfterScan ?? false

  async function toggle(next: boolean) {
    setSaving(true)
    // Optimistic: reflect the switch immediately, roll back on failure.
    setSettings((s) => (s ? { ...s, ai: { ...s.ai, autoAnalysisAfterScan: next } } : s))
    try {
      const r = await systemSettingsApi.updateAi(next)
      setSettings(r.data)
      toast.success(next ? "AI analysis after scan enabled" : "AI analysis after scan disabled")
    } catch {
      setSettings((s) => (s ? { ...s, ai: { ...s.ai, autoAnalysisAfterScan: !next } } : s))
      toast.error("Could not update the setting")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Automatic AI analysis</CardTitle>
        <CardDescription>Control the AI pipeline that runs right after a scan completes.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <Label>Analyse findings after each scan</Label>
            <p className="text-xs text-muted-foreground mt-0.5">
              When on, a completed scan automatically schedules AI investigation of its
              findings. Turn it off to import findings without triggering the AI pipeline.
            </p>
          </div>
          {settings === null ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" />
          ) : (
            <Switch checked={enabled} onCheckedChange={toggle} disabled={saving} />
          )}
        </div>
      </CardContent>
    </Card>
  )
}

/**
 * The ZAP integration, wired to the backend. "Test Connection" makes a REAL call
 * to ZAP's version endpoint with the entered (or stored) key, so a green result
 * means ZAP genuinely answered. The API key is write-only: the field is blank
 * unless you are changing it, and the backend never returns the stored value.
 */
function ZapIntegrationSettings() {
  const [settings, setSettings] = React.useState<SystemSettings | null>(null)
  const [baseUrl, setBaseUrl] = React.useState("")
  const [apiKey, setApiKey] = React.useState("")
  const [status, setStatus] = React.useState<"connected" | "failed" | "unknown">("unknown")
  const [statusText, setStatusText] = React.useState<string>("")
  const [testing, setTesting] = React.useState(false)
  const [saving, setSaving] = React.useState(false)

  const load = React.useCallback(() => {
    systemSettingsApi
      .get()
      .then((r) => {
        setSettings(r.data)
        setBaseUrl(r.data.zap.baseUrl ?? "")
      })
      .catch(() => toast.error("Could not load ZAP settings"))
  }, [])
  React.useEffect(() => load(), [load])

  const keyConfigured = settings?.zap.apiKeyConfigured ?? false

  async function testConnection() {
    setTesting(true)
    setStatus("unknown")
    try {
      // Send only what the user changed: an empty key means "use the stored one".
      const r = await systemSettingsApi.testZap({
        baseUrl: baseUrl || undefined,
        apiKey: apiKey || undefined,
      })
      setStatus(r.data.connected ? "connected" : "failed")
      setStatusText(r.data.connected && r.data.version ? `ZAP ${r.data.version}` : r.data.message)
      if (r.data.connected) toast.success(`ZAP responded${r.data.version ? ` — v${r.data.version}` : ""}`)
      else toast.error(r.data.message)
    } catch {
      setStatus("failed")
      toast.error("Test failed")
    } finally {
      setTesting(false)
    }
  }

  async function save() {
    setSaving(true)
    try {
      const body: { baseUrl?: string; apiKey?: string } = {}
      if (baseUrl && baseUrl !== (settings?.zap.baseUrl ?? "")) body.baseUrl = baseUrl
      if (apiKey) body.apiKey = apiKey // only send a new key when one was typed
      if (Object.keys(body).length === 0) {
        toast.info("Nothing to save")
        return
      }
      const r = await systemSettingsApi.updateZap(body)
      setSettings(r.data)
      setApiKey("") // clear the write-only field after saving
      toast.success("ZAP settings saved")
    } catch {
      toast.error("Could not save ZAP settings")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base">OWASP ZAP</CardTitle>
            <CardDescription>DAST engine configuration</CardDescription>
          </div>
          <Badge
            variant="outline"
            className={
              status === "connected"
                ? "bg-green-500/10 text-green-600 border-green-500/30"
                : status === "failed"
                  ? "bg-red-500/10 text-red-600 border-red-500/30"
                  : "bg-muted text-muted-foreground"
            }
          >
            {status === "connected" ? (
              <><CheckCircle className="size-3 mr-1" />Connected</>
            ) : status === "failed" ? (
              <><XCircle className="size-3 mr-1" />Not reachable</>
            ) : (
              "Not Verified"
            )}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label>ZAP Base URL</Label>
          <Input
            value={baseUrl}
            placeholder="http://localhost:8080"
            onChange={(e) => setBaseUrl(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label>API Key</Label>
          <Input
            type="password"
            value={apiKey}
            placeholder={keyConfigured ? "•••••••• (leave blank to keep current)" : "Enter the ZAP API key"}
            onChange={(e) => setApiKey(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {keyConfigured
              ? "A key is configured. Type a new one to replace it; leave blank to keep it."
              : "No key configured yet."}
            {statusText ? ` · ${statusText}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={testConnection} disabled={testing}>
            {testing ? <Loader2 className="size-4 animate-spin" /> : null}
            Test Connection
          </Button>
          <Button variant="outline" onClick={save} disabled={saving}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Save
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
