"use client"

import { AppearanceSettings } from "@/components/settings/appearance-settings"
import { SecuritySettings } from "@/components/settings/security-settings"
import { SessionSettings } from "@/components/settings/session-settings"
import { PageHeader } from "@/components/shared/page-header"
import { PageTabs } from "@/components/shared/page-tabs"
import { SETTINGS_PAGE } from "@/lib/navigation"

export default function SettingsPage() {
  return (
    <div className="dashboard-enter mx-auto flex max-w-5xl flex-col gap-6">
      <PageHeader
        title="Settings"
        description="Your theme, your second factors and your signed-in devices"
      />
      <PageTabs
        page={SETTINGS_PAGE}
        panels={{
          appearance: <AppearanceSettings />,
          security: <SecuritySettings />,
          sessions: <SessionSettings />,
        }}
      />
    </div>
  )
}
