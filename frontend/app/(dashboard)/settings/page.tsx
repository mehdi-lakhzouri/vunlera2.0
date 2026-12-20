"use client"

import * as React from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Laptop, Lock, Palette } from "lucide-react"

import { AppearanceSettings } from "@/components/settings/appearance-settings"
import { SecuritySettings } from "@/components/settings/security-settings"
import { SessionSettings } from "@/components/settings/session-settings"
import { PageHeader } from "@/components/shared/page-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

const TABS = [
  { id: "appearance", label: "Appearance", icon: Palette, content: AppearanceSettings },
  { id: "security", label: "Security", icon: Lock, content: SecuritySettings },
  { id: "sessions", label: "Sessions", icon: Laptop, content: SessionSettings },
] as const

export default function SettingsPage() {
  return (
    <React.Suspense>
      <Settings />
    </React.Suspense>
  )
}

function Settings() {
  const router = useRouter()
  const requested = useSearchParams().get("tab")
  const tab = TABS.find(({ id }) => id === requested)?.id ?? TABS[0].id

  return (
    <div className="dashboard-enter mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Settings"
        description="Your theme, your second factors and your signed-in devices"
      />

      <Tabs
        value={tab}
        onValueChange={(next) =>
          router.replace(`/settings?tab=${next}`, { scroll: false })
        }
        className="enter-up"
      >
        <TabsList>
          {TABS.map(({ id, label, icon: Icon }) => (
            <TabsTrigger key={id} value={id} className="px-3">
              <Icon className="size-3.5" />
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        {TABS.map(({ id, content: Content }) => (
          <TabsContent key={id} value={id} className="mt-4 space-y-4">
            <Content />
          </TabsContent>
        ))}
      </Tabs>
    </div>
  )
}
