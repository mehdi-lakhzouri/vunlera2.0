"use client"

import * as React from "react"

import { AppSidebar } from "@/components/layout/app-sidebar"
import { CommandMenu } from "@/components/layout/command-menu"
import { Crumbs } from "@/components/layout/crumbs"
import { Navbar } from "@/components/layout/navbar"
import { TopNav } from "@/components/layout/top-nav"
import { TopTools } from "@/components/layout/top-tools"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { useIsMobile } from "@/hooks/use-mobile"
import { navPart, useNavLayout } from "@/hooks/use-nav-layout"
import { cn } from "@/lib/utils"

/** What surrounds every page: the menu, on the side or across the top, and the tools. */
export function AppShell({ children }: { children: React.ReactNode }) {
  const [layout] = useNavLayout()
  // A phone has no width for it: its menu opens from the side.
  const onTop = !useIsMobile() && layout === "navbar"
  const [searching, setSearching] = React.useState(false)

  React.useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        setSearching(true)
      }
    }
    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  const tools = <TopTools compact={onTop} onSearch={() => setSearching(true)} />

  // The page keeps its place in the tree: moving the menu does not reload it.
  return (
    <SidebarProvider className={cn(onTop && "flex-col bg-sidebar")}>
      <CommandMenu open={searching} onOpenChange={setSearching} />
      {onTop ? <Navbar>{tools}</Navbar> : <AppSidebar />}
      <SidebarInset
        {...navPart("page")}
        className={cn("min-w-0", onTop && "m-2 mt-0 w-auto rounded-2xl shadow-sm")}
      >
        {onTop ? null : <TopNav>{tools}</TopNav>}
        <div className="mx-auto w-full max-w-screen-2xl min-w-0 flex-1 p-4 sm:p-6">
          {onTop ? (
            <React.Suspense>
              <Crumbs className="mb-5" />
            </React.Suspense>
          ) : null}
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  )
}
