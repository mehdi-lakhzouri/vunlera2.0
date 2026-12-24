"use client"

import * as React from "react"
import { useSearchParams } from "next/navigation"

import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useSession } from "@/lib/auth/session"
import { currentTab, openTab, visibleItems, type NavItem } from "@/lib/navigation"

interface PageTabsProps {
  /** The page. Its tabs are declared with it, in the navigation. */
  page: NavItem
  /** What each tab shows, by id. Only the open one is mounted. */
  panels: Record<string, React.ReactNode>
  /** Shown next to the label. */
  counts?: Record<string, React.ReactNode>
}

/** The parts of a page. The open one is in the address, to link to it. */
export const PageTabs = (props: PageTabsProps) => (
  <React.Suspense>
    <TabsFromAddress {...props} />
  </React.Suspense>
)

function TabsFromAddress({ page, panels, counts }: PageTabsProps) {
  const { can } = useSession()
  const tabs = visibleItems(page.tabs ?? [], can)
  const tab = currentTab(page, useSearchParams().get("tab"), can)
  if (!tab) return null

  return (
    <Tabs
      value={tab.id}
      onValueChange={(id) => openTab(page, id)}
      className="enter-up gap-6"
    >
      <div className="overflow-x-auto overflow-y-hidden border-b">
        <TabsList
          variant="line"
          aria-label={page.label}
          className="gap-4 p-0 group-data-horizontal/tabs:h-10"
        >
          {tabs.map(({ id, label, icon: Icon }) => (
            <TabsTrigger
              key={id}
              value={id}
              className="h-full flex-none group-data-horizontal/tabs:after:bottom-0"
            >
              <Icon aria-hidden="true" />
              {label}{" "}
              {counts?.[id] !== undefined ? (
                <Badge variant="secondary" className="h-4.5 px-1.5 tabular-nums">
                  {counts[id]}
                </Badge>
              ) : null}
            </TabsTrigger>
          ))}
        </TabsList>
      </div>
      {tabs.map(({ id }) => (
        <TabsContent key={id} value={id} className="flex flex-col gap-4">
          {panels[id]}
        </TabsContent>
      ))}
    </Tabs>
  )
}
