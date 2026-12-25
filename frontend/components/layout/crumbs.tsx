"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"

import {
  CAPABILITIES,
  capabilityOf,
} from "@/components/zap/capabilities/capability-meta"
import { targetHref } from "@/components/targets/use-target-actions"
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { navPart } from "@/hooks/use-nav-layout"
import { useProject } from "@/lib/api/projects"
import { useScan, type ScanPath } from "@/lib/api/scans"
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
import { cn } from "@/lib/utils"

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

function ScanName(path: ScanPath) {
  const { data } = useScan(path)
  return data?.name ?? "Scan"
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
export function Crumbs({ className }: { className?: string }) {
  const pathname = usePathname()
  const { can } = useSession()
  const group = ALL_GROUPS.find(({ items }) =>
    items.some((item) => isCurrent(item, pathname)),
  )
  const entry = group?.items.find((item) => isCurrent(item, pathname))
  const [, projectId, targetId, scanId] =
    /^\/projects\/([^/]+)(?:\/targets\/([^/]+)(?:\/scans\/([^/]+))?)?/.exec(
      pathname,
    ) ?? []
  const [, zapTab, zapId] =
    /^\/zap\/(rules|policies|capabilities)\/([^/]+)/.exec(pathname) ?? []

  // Between the entry and what is shown.
  let parent: { href: string; label: React.ReactNode } | undefined
  if (scanId) {
    parent = {
      href: targetHref({ projectId, id: targetId }),
      label: <TargetName projectId={projectId} id={targetId} />,
    }
  } else if (targetId) {
    parent = { href: `/projects/${projectId}`, label: <ProjectName id={projectId} /> }
  } else if (zapTab) {
    const label = ZAP_PAGE.tabs?.find(({ id }) => id === zapTab)?.label
    parent = { href: tabHref(ZAP_PAGE, zapTab), label }
  }

  let detail: React.ReactNode = null
  if (pathname === "/dashboard/profile") detail = "Profile"
  else if (pathname === "/scans/new") detail = "New scan"
  else if (scanId) {
    detail = <ScanName projectId={projectId} targetId={targetId} id={scanId} />
  } else if (targetId) detail = <TargetName projectId={projectId} id={targetId} />
  else if (projectId) detail = <ProjectName id={projectId} />
  else if (zapTab === "rules") detail = <ZapRuleName id={zapId} />
  else if (zapTab === "policies") detail = <ZapPolicyName id={zapId} />
  else if (zapTab) detail = <ZapCapabilityName slug={zapId} />
  else if (entry && currentTab(entry, null, can)) detail = <TabName page={entry} />

  return (
    <Breadcrumb
      {...navPart("crumbs")}
      className={cn("hidden min-w-0 overflow-hidden md:flex", className)}
    >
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
