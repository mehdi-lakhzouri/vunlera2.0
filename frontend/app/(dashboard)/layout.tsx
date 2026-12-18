"use client"

import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { AppSidebar } from "@/components/layout/app-sidebar"
import { TopNav } from "@/components/layout/top-nav"
import { TooltipProvider } from "@/components/ui/tooltip"
import { RequireAuth } from "@/components/auth/require-auth"
import { RequireOnboarded } from "@/components/auth/require-onboarded"
import { TourProvider } from "@/lib/tour/tour-context"

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <RequireOnboarded>
        <TourProvider>
          <TooltipProvider>
            <SidebarProvider>
              <AppSidebar />
              <SidebarInset className="min-h-svh min-w-0">
                <TopNav />
                <main className="min-w-0 flex-1 p-6">
                  {children}
                </main>
              </SidebarInset>
            </SidebarProvider>
          </TooltipProvider>
        </TourProvider>
      </RequireOnboarded>
    </RequireAuth>
  )
}
