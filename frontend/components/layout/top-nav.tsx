import * as React from "react"

import { Crumbs } from "@/components/layout/crumbs"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

/** Above a page, next to the sidebar. On a phone, it opens the menu. */
export const TopNav = ({
  children,
}: {
  /** On the right. */
  children: React.ReactNode
}) => (
  <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur md:rounded-t-2xl">
    <SidebarTrigger className="-ml-1" />
    <Separator orientation="vertical" className="my-auto h-4" />
    <React.Suspense>
      <Crumbs />
    </React.Suspense>
    {children}
  </header>
)
