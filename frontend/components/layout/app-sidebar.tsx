"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { ChevronDown, ChevronsUpDown } from "lucide-react"

import { DashboardLogo } from "@/components/layout/dashboard-logo"
import { UserMenu } from "@/components/layout/user-menu"
import { UserAvatar } from "@/components/shared/user-avatar"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { navPart } from "@/hooks/use-nav-layout"
import { useSession } from "@/lib/auth/session"
import {
  isCurrent,
  MAIN_NAV,
  visibleGroups,
  type NavGroup,
} from "@/lib/navigation"
import { cn } from "@/lib/utils"

function SidebarSection({ label, items, folded }: NavGroup) {
  const pathname = usePathname()
  const { state, isMobile, setOpenMobile } = useSidebar()

  return (
    <Collapsible defaultOpen>
      <SidebarGroup>
        {state === "expanded" || isMobile ? (
          <SidebarGroupLabel asChild>
            <CollapsibleTrigger
              {...(folded ? navPart(label) : null)}
              className="group/trigger flex w-full items-center justify-between transition-colors hover:text-foreground"
            >
              {label}
              <ChevronDown className="size-3.5 text-muted-foreground transition-transform duration-200 group-data-[state=open]/trigger:rotate-180" />
            </CollapsibleTrigger>
          </SidebarGroupLabel>
        ) : null}
        <CollapsibleContent>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    asChild
                    isActive={isCurrent(item, pathname)}
                    tooltip={item.label}
                  >
                    <Link
                      {...navPart(item.href)}
                      href={item.href}
                      aria-current={isCurrent(item, pathname) ? "page" : undefined}
                      onClick={() => setOpenMobile(false)}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  )
}

export function AppSidebar() {
  const { state, isMobile } = useSidebar()
  const { user, can } = useSession()
  const isCollapsed = state === "collapsed" && !isMobile

  return (
    <Sidebar collapsible="icon" variant="inset">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              asChild
              tooltip="Vunlera IA"
              className="[&_svg]:size-auto"
            >
              <Link
                {...navPart("logo")}
                href="/dashboard"
                aria-label="Vunlera IA dashboard"
                className={cn(
                  "flex w-full items-center",
                  isCollapsed ? "justify-center" : "justify-start",
                )}
              >
                <DashboardLogo collapsed={isCollapsed} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        {visibleGroups(MAIN_NAV, can).map((section) => (
          <SidebarSection key={section.label} {...section} />
        ))}
      </SidebarContent>

      {user ? (
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <UserMenu user={user} side="top" align="start">
                <SidebarMenuButton
                  size="lg"
                  tooltip={user.name}
                  className="transition-colors data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                  <UserAvatar name={user.name} />
                  <div className="flex min-w-0 flex-1 flex-col text-left">
                    <span className="truncate text-sm leading-none font-semibold">
                      {user.name}
                    </span>
                    <span className="mt-0.5 truncate text-xs leading-none text-muted-foreground">
                      {user.email}
                    </span>
                  </div>
                  <ChevronsUpDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
                </SidebarMenuButton>
              </UserMenu>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      ) : null}
    </Sidebar>
  )
}
