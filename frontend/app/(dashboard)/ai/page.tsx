"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Boxes, Gauge, Layers, Scale, Server } from "lucide-react"

import { ModelsPanel } from "@/components/ai/models-panel"
import { PolicyPanel } from "@/components/ai/policy-panel"
import { ProfilesPanel } from "@/components/ai/profiles-panel"
import { ProvidersPanel } from "@/components/ai/providers-panel"
import { SummaryPanel } from "@/components/ai/summary-panel"
import { UsagePanel, type AiTab } from "@/components/ai/usage-panel"
import { PageHeader } from "@/components/shared/page-header"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useAiStatus } from "@/lib/api/ai"
import { useSession } from "@/lib/auth/session"
import { cn } from "@/lib/utils"

const TABS: { id: AiTab; label: string; icon: typeof Gauge }[] = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "providers", label: "Providers", icon: Server },
  { id: "models", label: "Models", icon: Boxes },
  { id: "profiles", label: "Profiles", icon: Layers },
  { id: "policy", label: "Policy", icon: Scale },
]

/** Administrators change the settings; everyone else reads a summary. */
export default function AiSettingsPage() {
  const { can } = useSession()
  if (!can("ai-settings:manage")) {
    return (
      <div className="dashboard-enter space-y-6">
        <PageHeader
          title="AI settings"
          description="The model behind each AI task. Only an administrator can change it."
        />
        <SummaryPanel />
      </div>
    )
  }
  return (
    <React.Suspense>
      <AiSettings />
    </React.Suspense>
  )
}

function AiSettings() {
  const router = useRouter()
  const requested = useSearchParams().get("tab")
  const tab = TABS.find(({ id }) => id === requested)?.id ?? TABS[0].id
  const open = (next: AiTab) =>
    router.replace(`/ai?tab=${next}`, { scroll: false })

  return (
    <div className="dashboard-enter space-y-6">
      <PageHeader
        title="AI settings"
        description="The providers, models and limits behind every AI task of the engine."
      >
        <EngineStatus />
      </PageHeader>

      <Tabs
        value={tab}
        onValueChange={(next) => open(next as AiTab)}
        className="enter-up"
      >
        <TabsList className="max-w-full overflow-x-auto">
          {TABS.map(({ id, label, icon: Icon }) => (
            <TabsTrigger key={id} value={id} className="px-3">
              <Icon className="size-3.5" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview" className="mt-4 space-y-4">
          <UsagePanel onOpen={open} />
        </TabsContent>
        <TabsContent value="providers" className="mt-4 space-y-4">
          <ProvidersPanel />
        </TabsContent>
        <TabsContent value="models" className="mt-4 space-y-4">
          <ModelsPanel />
        </TabsContent>
        <TabsContent value="profiles" className="mt-4 space-y-4">
          <ProfilesPanel />
        </TabsContent>
        <TabsContent value="policy" className="mt-4 space-y-4">
          <PolicyPanel />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/** Whether backend-next reaches the Python engine, checked on opening. */
function EngineStatus() {
  const { data } = useAiStatus()
  if (!data) return null
  const up = data === "up"
  return (
    <Badge variant={up ? "secondary" : "destructive"} className="h-7 px-2.5">
      <span
        aria-hidden
        className={cn("size-1.5 rounded-full", up ? "bg-green-500" : "bg-destructive-foreground")}
      />
      {up ? "AI engine online" : "AI engine offline"}
    </Badge>
  )
}
