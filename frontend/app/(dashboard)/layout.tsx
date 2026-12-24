"use client"

import { SessionGuard } from "@/components/auth/session-guard"
import { AppShell } from "@/components/layout/app-shell"
import { TourProvider } from "@/lib/tour/tour-context"

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGuard>
      <TourProvider>
        <AppShell>{children}</AppShell>
      </TourProvider>
    </SessionGuard>
  )
}
