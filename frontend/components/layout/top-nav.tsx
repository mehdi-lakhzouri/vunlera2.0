"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { toast } from "sonner"
import { useAuth } from "@/lib/auth/auth-context"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Button } from "@/components/ui/button"
import { Separator } from "@/components/ui/separator"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList,
  BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Bell, Compass, Search, Sun, Moon, LogOut, User, Users, Settings, ChevronDown } from "lucide-react"
import { useTheme } from "@/components/theme-provider"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn, formatRelativeTime } from "@/lib/utils"
import { CommandMenu } from "@/components/layout/command-menu"
import { useNotifications } from "@/lib/notifications/notifications-context"
import { notificationsApi } from "@/lib/api/endpoints"
import type { AppNotification } from "@/lib/api/types"
import { NOTIFICATION_SEVERITY_DOT } from "@/lib/projects/ui"
import { useTour } from "@/lib/tour/tour-context"

const routeLabels: Record<string, string> = {
  dashboard: "Overview",
  "active-scan-policies": "Active Scan Policies",
  "active-scan-guardrails": "Active Scan Guardrails",
  "active-scan-approvals": "Active Scan Approvals",
  projects: "Projects",
  notifications: "Notifications",
  targets: "Targets",
  scans: "Scans",
  findings: "Findings",
  reports: "Reports",
  admin: "Administration",
  roles: "Roles",
  invitations: "Invitations",
  "audit-logs": "Audit Logs",
  "system-health": "System Health",
  users: "Users",
  settings: "Settings",
}

export function TopNav() {
  const pathname = usePathname()
  const router = useRouter()
  const { user, isAdmin, logout } = useAuth()
  const { resolvedTheme, setTheme } = useTheme()
  const { start: startTour } = useTour()
  const [commandOpen, setCommandOpen] = React.useState(false)

  const displayName =
    user?.profile?.displayName ??
    (user?.profile ? `${user.profile.firstName} ${user.profile.lastName}` : user?.email ?? "Account")
  const initials = displayName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase()

  async function handleSignOut() {
    await logout()
    toast.success("Signed out.")
    router.replace("/login")
  }

  const segments = pathname.split("/").filter(Boolean)

  React.useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setCommandOpen(true)
      }
    }
    document.addEventListener("keydown", down)
    return () => document.removeEventListener("keydown", down)
  }, [])

  return (
    <>
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />
      <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 backdrop-blur px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="h-4" />

        <Breadcrumb className="hidden md:flex">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink asChild>
                <Link href="/dashboard" className="text-muted-foreground hover:text-foreground">SSTM</Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
            {segments.map((seg, i) => (
              <React.Fragment key={seg}>
                <BreadcrumbSeparator />
                <BreadcrumbItem>
                  {i === segments.length - 1 ? (
                    <BreadcrumbPage>{routeLabels[seg] ?? seg}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink asChild>
                      <Link
                        href={"/" + segments.slice(0, i + 1).join("/")}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        {routeLabels[seg] ?? seg}
                      </Link>
                    </BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </React.Fragment>
            ))}
          </BreadcrumbList>
        </Breadcrumb>

        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setCommandOpen(true)} className="text-muted-foreground">
            <Search className="size-4" />
          </Button>

          <Button
            variant="ghost"
            size="icon"
            onClick={(event) =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark", event)
            }
            className="text-muted-foreground"
          >
            {resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>

          {(user?.role === "ADMIN" || user?.role === "PENTESTER") && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Replay guided tour"
              onClick={startTour}
              className="text-muted-foreground"
            >
              <Compass className="size-4" />
            </Button>
          )}

          <NotificationBell />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className="flex items-center gap-1.5 px-2">
                <Avatar className="size-6">
                  <AvatarFallback className="text-xs bg-primary text-primary-foreground">
                    {initials}
                  </AvatarFallback>
                </Avatar>
                <span className="hidden sm:block text-sm font-medium">{displayName.split(" ")[0]}</span>
                <ChevronDown className="size-3 text-muted-foreground" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium">{displayName}</span>
                  <span className="text-xs text-muted-foreground font-normal">{user?.email}</span>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href="/dashboard/profile" className="flex items-center gap-2">
                  <User className="size-4" />Profile
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href="/settings" className="flex items-center gap-2">
                  <Settings className="size-4" />Settings
                </Link>
              </DropdownMenuItem>
              {isAdmin ? (
                <DropdownMenuItem asChild>
                  <Link href="/admin/users" className="flex items-center gap-2">
                    <Users className="size-4" />User management
                  </Link>
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onClick={handleSignOut}
                className="flex items-center gap-2 text-destructive focus:text-destructive"
              >
                <LogOut className="size-4" />Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
    </>
  )
}

function NotificationBell() {
  const { unreadCount, refresh } = useNotifications()
  const router = useRouter()
  const [items, setItems] = React.useState<AppNotification[]>([])
  const [loading, setLoading] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  const load = React.useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await notificationsApi.list({ limit: 8 })
      setItems(data)
    } catch {
      // ignore transient errors in the bell
    } finally {
      setLoading(false)
    }
  }, [])

  async function handleOpenChange(open: boolean) {
    if (open) {
      await load()
      void refresh()
    }
  }

  async function handleClick(n: AppNotification) {
    if (!n.isRead) {
      try {
        await notificationsApi.markRead(n.id)
        setItems(prev => prev.map(x => (x.id === n.id ? { ...x, isRead: true } : x)))
        void refresh()
      } catch {
        // ignore — navigation still proceeds
      }
    }
    router.push(n.projectId ? `/projects/${n.projectId}` : "/notifications")
  }

  async function markAll() {
    setBusy(true)
    try {
      await notificationsApi.markAllRead()
      await Promise.all([refresh(), load()])
    } finally {
      setBusy(false)
    }
  }

  return (
    <DropdownMenu onOpenChange={handleOpenChange}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative text-muted-foreground">
          <Bell className="size-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Notifications</span>
          {unreadCount > 0 && (
            <Button variant="ghost" size="sm" className="h-7 text-xs" disabled={busy} onClick={markAll}>
              Mark all read
            </Button>
          )}
        </div>
        <ScrollArea className="h-80">
          {loading ? (
            <div className="p-6 text-center text-sm text-muted-foreground">Loading…</div>
          ) : items.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">You&apos;re all caught up.</div>
          ) : (
            items.map(n => (
              <button
                key={n.id}
                onClick={() => handleClick(n)}
                className={cn(
                  "w-full border-b px-3 py-2.5 text-left last:border-0 hover:bg-muted/50",
                  !n.isRead && "bg-primary/5",
                )}
              >
                <div className="flex items-start gap-2">
                  <div className={cn("mt-1 size-2 shrink-0 rounded-full", !n.isRead ? NOTIFICATION_SEVERITY_DOT[n.severity] : "bg-muted")} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-tight">{n.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.message}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">{formatRelativeTime(n.createdAt)}</p>
                  </div>
                </div>
              </button>
            ))
          )}
        </ScrollArea>
        <div className="border-t px-3 py-2">
          <Button variant="ghost" size="sm" className="w-full text-xs" asChild>
            <Link href="/notifications">View all notifications</Link>
          </Button>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
