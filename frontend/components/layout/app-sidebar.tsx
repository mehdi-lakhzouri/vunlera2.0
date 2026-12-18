"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { toast } from "sonner"
import { DashboardLogo } from "@/components/layout/dashboard-logo"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarMenuBadge, SidebarSeparator, useSidebar,
} from "@/components/ui/sidebar"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  FolderOpen, Target, ScanLine, Bug,
  Users, Shield, UserPlus, ScrollText, Activity,
  ChevronDown, LayoutDashboard, Bell,
  ChevronsUpDown, LogOut, User, Settings, BadgeCheck, ShieldCheck, ShieldAlert,
  FileText,
} from "lucide-react"
import { useAuth } from "@/lib/auth/auth-context"
import { cn } from "@/lib/utils"

const mainNav = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/projects", label: "Projects", icon: FolderOpen },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/targets", label: "Targets", icon: Target },
  { href: "/scans", label: "Scans", icon: ScanLine },
  { href: "/active-scan-policies", label: "Active Scan Policies", icon: ShieldCheck },
  { href: "/active-scan-guardrails", label: "Active Scan Guardrails", icon: ShieldAlert },
  { href: "/active-scan-approvals", label: "Active Scan Approvals", icon: BadgeCheck },
  { href: "/findings", label: "Findings", icon: Bug },
  { href: "/reports", label: "Reports", icon: FileText },
  { href: "/settings", label: "Settings", icon: Settings },
]

const adminNav = [
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/roles", label: "Roles", icon: Shield },
  { href: "/admin/invitations", label: "Invitations", icon: UserPlus },
  { href: "/admin/audit-logs", label: "Audit Logs", icon: ScrollText },
  { href: "/admin/system-health", label: "System Health", icon: Activity },
]

type NavItem = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; badge?: string }

interface NavGroupProps {
  label: string
  items: NavItem[]
  defaultOpen?: boolean
}

function NavGroup({ label, items, defaultOpen = true }: NavGroupProps) {
  const pathname = usePathname()
  const { state } = useSidebar()
  const isCollapsed = state === "collapsed"

  return (
    <Collapsible defaultOpen={defaultOpen}>
      <SidebarGroup>
        {!isCollapsed && (
          <SidebarGroupLabel asChild>
            <CollapsibleTrigger className="flex w-full items-center justify-between hover:text-foreground transition-colors">
              {label}
              <ChevronDown className="size-3.5 text-muted-foreground transition-transform duration-200 group-data-[state=open]:rotate-180" />
            </CollapsibleTrigger>
          </SidebarGroupLabel>
        )}
        <CollapsibleContent>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map(item => {
                const isActive = pathname === item.href || pathname.startsWith(item.href + "/")
                return (
                  <SidebarMenuItem key={item.href}>
                    <SidebarMenuButton asChild isActive={isActive} tooltip={item.label}>
                      <Link href={item.href} className="flex items-center gap-2">
                        <item.icon className="size-4" />
                        <span>{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                    {"badge" in item && item.badge && (
                      <SidebarMenuBadge>{item.badge}</SidebarMenuBadge>
                    )}
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </CollapsibleContent>
      </SidebarGroup>
    </Collapsible>
  )
}

const roleColors: Record<string, string> = {
  ADMIN: "bg-red-500/15 text-red-600 border-red-500/30 dark:text-red-400",
  PENTESTER: "bg-blue-500/15 text-blue-600 border-blue-500/30 dark:text-blue-400",
  VIEWER: "bg-muted text-muted-foreground border-border",
}

export function AppSidebar() {
  const router = useRouter()
  const { state } = useSidebar()
  const { user, isAdmin, logout } = useAuth()
  const visibleMainNav = user?.role === "VIEWER"
    ? mainNav.filter(
        (item) =>
          item.href !== "/active-scan-policies" &&
          item.href !== "/active-scan-guardrails" &&
          // Reports are gated on project WRITE access, matching the roles
          // matrix (export_reports: Admin, Pentester — not Viewer). Every
          // report route would 404 for a VIEWER, so the nav entry would only
          // ever lead to an empty page.
          item.href !== "/reports",
      )
    : mainNav
  const isCollapsed = state === "collapsed"
  const displayName =
    user?.profile?.displayName ??
    (user?.profile ? `${user.profile.firstName} ${user.profile.lastName}` : user?.email ?? "Account")
  const initials = displayName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()
  const roleLabel = user?.role ? user.role.toLowerCase() : "user"

  async function handleSignOut() {
    await logout()
    toast.success("Signed out.")
    router.replace("/login")
  }

  return (
    <Sidebar collapsible="icon" variant="sidebar">
      <SidebarHeader className="border-b border-sidebar-border pb-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild tooltip="Smart Security Testing">
              <Link
                href="/dashboard"
                aria-label="Open Smart Security Testing dashboard"
                className={cn("flex w-full items-center", isCollapsed ? "justify-center" : "justify-start")}
              >
                <DashboardLogo collapsed={isCollapsed} />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="gap-0">
        <NavGroup label="Main" items={visibleMainNav} />
        {isAdmin ? (
          <>
            <SidebarSeparator />
            <NavGroup label="Administration" items={adminNav} />
          </>
        ) : null}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border p-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton
                  size="lg"
                  tooltip={`${displayName} · ${roleLabel}`}
                  className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
                >
                  <Avatar className="size-8 rounded-lg shrink-0">
                    <AvatarFallback className="rounded-lg bg-primary text-primary-foreground text-xs font-bold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex flex-col min-w-0 flex-1 text-left">
                    <span className="text-sm font-semibold leading-none truncate">{displayName}</span>
                    <span className="text-xs text-muted-foreground leading-none mt-0.5 truncate">{user?.email}</span>
                  </div>
                  <ChevronsUpDown className="size-4 text-muted-foreground ml-auto shrink-0" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>

              <DropdownMenuContent side="top" align="start" sideOffset={8} className="w-60">
                <DropdownMenuLabel className="p-0 font-normal">
                  <div className="flex items-center gap-3 px-3 py-2.5">
                    <Avatar className="size-10 rounded-lg shrink-0">
                      <AvatarFallback className="rounded-lg bg-primary text-primary-foreground font-bold">
                        {initials}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex flex-col min-w-0 gap-1">
                      <span className="text-sm font-semibold leading-none truncate">{displayName}</span>
                      <span className="text-xs text-muted-foreground truncate">{user?.email}</span>
                      {user?.role ? (
                        <Badge variant="outline" className={cn("text-[10px] px-1.5 py-0 h-4 w-fit capitalize mt-0.5", roleColors[user.role])}>
                          <BadgeCheck className="size-2.5 mr-0.5" />
                          {roleLabel}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="gap-2 cursor-pointer" asChild>
                  <Link href="/dashboard/profile">
                    <User className="size-4 text-muted-foreground" />
                    <span>Profile</span>
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem className="gap-2 cursor-pointer" asChild>
                  <Link href="/settings">
                    <Settings className="size-4 text-muted-foreground" />
                    <span>Settings</span>
                  </Link>
                </DropdownMenuItem>
                {isAdmin ? (
                  <DropdownMenuItem className="gap-2 cursor-pointer" asChild>
                    <Link href="/admin/users">
                      <Users className="size-4 text-muted-foreground" />
                      <span>User management</span>
                    </Link>
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="gap-2 cursor-pointer text-destructive focus:text-destructive focus:bg-destructive/10"
                  onClick={handleSignOut}
                >
                  <LogOut className="size-4" />
                  <span>Sign out</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  )
}
