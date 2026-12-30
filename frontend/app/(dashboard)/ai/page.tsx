"use client"


import { ActivityPanel } from "@/components/agent-activity/activity-panel"
import { ModelsPanel } from "@/components/ai/models-panel"
import { PolicyPanel } from "@/components/ai/policy-panel"
import { ProfilesPanel } from "@/components/ai/profiles-panel"
import { ProvidersPanel } from "@/components/ai/providers-panel"
import { SummaryPanel } from "@/components/ai/summary-panel"
import { UsagePanel, type AiTab } from "@/components/ai/usage-panel"
import { KnowledgePanel } from "@/components/knowledge/knowledge-panel"
import { PageHeader } from "@/components/shared/page-header"
import { PageTabs } from "@/components/shared/page-tabs"
import { Badge } from "@/components/ui/badge"
import { useAiStatus } from "@/lib/api/ai"
import { useSession } from "@/lib/auth/session"
import { AI_PAGE, openTab } from "@/lib/navigation"
import { cn } from "@/lib/utils"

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
  return <AiSettings />
}

function AiSettings() {
  return (
    <div className="dashboard-enter space-y-6">
      <PageHeader
        title="AI settings"
        description="The providers, models and limits behind every AI task of the engine."
      >
        <EngineStatus />
      </PageHeader>

      <PageTabs
        page={AI_PAGE}
        panels={{
          overview: <UsagePanel onOpen={(tab: AiTab) => openTab(AI_PAGE, tab)} />,
          providers: <ProvidersPanel />,
          models: <ModelsPanel />,
          profiles: <ProfilesPanel />,
          policy: <PolicyPanel />,
          knowledge: <KnowledgePanel />,
          activity: <ActivityPanel />,
        }}
      />
    </div>
  )
}

/** Whether backend-next reaches the Python engine, checked on opening. */
function EngineStatus() {
  const { data } = useAiStatus()
  if (!data) return null
  const { up } = data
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
