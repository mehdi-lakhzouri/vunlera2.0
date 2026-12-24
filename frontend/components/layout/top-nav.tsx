"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { ChevronDown, Compass, Moon, Search, Sun } from "lucide-react"

import { CommandMenu } from "@/components/layout/command-menu"
import { NotificationBell } from "@/components/layout/notification-bell"
import { UserMenu } from "@/components/layout/user-menu"
import { UserAvatar } from "@/components/shared/user-avatar"
import { useTheme } from "@/components/theme-provider"
import {
  CAPABILITIES,
  capabilityOf,
} from "@/components/zap/capabilities/capability-meta"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { Kbd, KbdGroup } from "@/components/ui/kbd"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useProject } from "@/lib/api/projects"
import { useProjectTarget } from "@/lib/api/targets"
import { useZapPolicy } from "@/lib/api/zap-policies"
import { useZapRule } from "@/lib/api/zap-rules"
import { useSession } from "@/lib/auth/session"
import {
  ALL_GROUPS,
  currentTab,
  isCurrent,
  tabHref,
  ZAP_PAGE,
  type NavItem,
} from "@/lib/navigation"
import { useTour } from "@/lib/tour/tour-context"

/** Shares the request of the project page. */
function ProjectName({ id }: { id: string }) {
  const { data } = useProject(id)
  return data?.name ?? "Project"
}

/** The same for the target page. */
function TargetName({ projectId, id }: { projectId: string; id: string }) {
  const { data } = useProjectTarget({ projectId, id })
  return data?.name ?? "Target"
}

function ZapRuleName({ id }: { id: string }) {
  const { data } = useZapRule(id)
  return data?.name ?? "Rule"
}

function ZapPolicyName({ id }: { id: string }) {
  const { data } = useZapPolicy(id)
  return data?.name ?? "Policy"
}

function ZapCapabilityName({ slug }: { slug: string }) {
  const name = capabilityOf(slug)
  return name ? CAPABILITIES[name].label : "Capability"
}

/** The open tab. Nothing when the page has none for this user. */
function TabName({ page }: { page: NavItem }) {
  const { can } = useSession()
  return currentTab(page, useSearchParams().get("tab"), can)?.label
}

/** The navigation entry of the page, then what it shows, if that is more. */
function Crumbs() {
  const pathname = usePathname()
  const { can } = useSession()
  const group = ALL_GROUPS.find(({ items }) =>
    items.some((item) => isCurrent(item, pathname)),
  )
  const entry = group?.items.find((item) => isCurrent(item, pathname))
  const [, projectId, targetId] =
    /^\/projects\/([^/]+)(?:\/targets\/([^/]+))?/.exec(pathname) ?? []
  const [, zapTab, zapId] =
    /^\/zap\/(rules|policies|capabilities)\/([^/]+)/.exec(pathname) ?? []

  // Between the entry and what is shown.
  let parent: { href: string; label: React.ReactNode } | undefined
  if (targetId) {
    parent = { href: `/projects/${projectId}`, label: <ProjectName id={projectId} /> }
  } else if (zapTab) {
    const label = ZAP_PAGE.tabs?.find(({ id }) => id === zapTab)?.label
    parent = { href: tabHref(ZAP_PAGE, zapTab), label }
  }

  let detail: React.ReactNode = null
  if (pathname === "/dashboard/profile") detail = "Profile"
  else if (targetId) detail = <TargetName projectId={projectId} id={targetId} />
  else if (projectId) detail = <ProjectName id={projectId} />
  else if (zapTab === "rules") detail = <ZapRuleName id={zapId} />
  else if (zapTab === "policies") detail = <ZapPolicyName id={zapId} />
  else if (zapTab) detail = <ZapCapabilityName slug={zapId} />
  else if (entry && currentTab(entry, null, can)) detail = <TabName page={entry} />

  return (
    <Breadcrumb className="hidden min-w-0 md:flex">
      <BreadcrumbList className="min-w-0 flex-nowrap">
        {group ? <BreadcrumbItem>{group.label}</BreadcrumbItem> : null}
        {entry ? (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              {detail ? (
                <BreadcrumbLink asChild>
                  <Link href={entry.href}>{entry.label}</Link>
                </BreadcrumbLink>
              ) : (
                <BreadcrumbPage>{entry.label}</BreadcrumbPage>
              )}
            </BreadcrumbItem>
          </>
        ) : null}
        {parent ? (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbLink asChild>
                <Link href={parent.href} className="truncate">
                  {parent.label}
                </Link>
              </BreadcrumbLink>
            </BreadcrumbItem>
          </>
        ) : null}
        {detail ? (
          <>
            <BreadcrumbSeparator />
            <BreadcrumbItem className="min-w-0">
              <BreadcrumbPage className="truncate">{detail}</BreadcrumbPage>
            </BreadcrumbItem>
          </>
        ) : null}
      </BreadcrumbList>
    </Breadcrumb>
  )
}

export function TopNav() {
  const { user } = useSession()
  const { resolvedTheme, setTheme } = useTheme()
  const { start: startTour } = useTour()
  const [commandOpen, setCommandOpen] = React.useState(false)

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
      <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 px-4 backdrop-blur md:rounded-t-2xl">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="my-auto h-4" />
        <React.Suspense>
          <Crumbs />
        </React.Suspense>

        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="outline"
            size="sm"
            aria-label="Search or run a command"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => setCommandOpen(true)}
            className="mr-1 text-muted-foreground lg:w-56 lg:justify-start"
          >
            <Search data-icon="inline-start" />
            <span className="hidden lg:inline">Search…</span>
            <KbdGroup className="ml-auto hidden lg:inline-flex">
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd>
            </KbdGroup>
          </Button>

          <Button
            variant="ghost"
            size="icon"
            aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} mode`}
            onClick={(event) =>
              setTheme(resolvedTheme === "dark" ? "light" : "dark", event)
            }
            className="text-muted-foreground"
          >
            {resolvedTheme === "dark" ? (
              <Sun className="size-4" />
            ) : (
              <Moon className="size-4" />
            )}
          </Button>

          <Button
            variant="ghost"
            size="icon"
            aria-label="Replay guided tour"
            onClick={startTour}
            className="text-muted-foreground"
          >
            <Compass className="size-4" />
          </Button>

          <NotificationBell />

          {user ? (
            <UserMenu user={user} align="end">
              <Button
                variant="ghost"
                size="sm"
                aria-label="Account menu"
                className="flex items-center gap-1.5 px-2"
              >
                <UserAvatar name={user.name} className="size-6 rounded-full after:rounded-full" />
                <span className="hidden max-w-32 truncate text-sm font-medium sm:block">
                  {user.name.split(" ")[0]}
                </span>
                <ChevronDown className="size-3 text-muted-foreground" />
              </Button>
            </UserMenu>
          ) : null}
        </div>
      </header>
    </>
  )
}
