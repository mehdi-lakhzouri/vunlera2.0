"use client"

import { SessionGuard } from "@/components/auth/session-guard"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { TopNav } from "@/components/layout/top-nav"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { TourProvider } from "@/lib/tour/tour-context"

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <SessionGuard>
      <TourProvider>
        <SidebarProvider>
          <AppSidebar />
          <SidebarInset className="min-w-0">
            <TopNav />
            <div className="mx-auto w-full max-w-screen-2xl min-w-0 flex-1 p-4 sm:p-6">
              {children}
            </div>
          </SidebarInset>
        </SidebarProvider>
      </TourProvider>
    </SessionGuard>
  )
}
