"use client"

import * as React from "react"
import Link from "next/link"
import {
  Bug,
  FilePen,
  FileSearch,
  Gauge,
  History,
  MoreHorizontal,
  Play,
  ScanLine,
  Settings2,
  ShieldAlert,
  Swords,
} from "lucide-react"

import { findingsHref } from "@/components/findings/finding-meta"
import { ActivityTab } from "@/components/scans/detail/activity-tab"
import { AlertsTab } from "@/components/scans/detail/alerts-tab"
import { AttackRulesTab } from "@/components/scans/detail/attack-rules-tab"
import { ConfigurationTab } from "@/components/scans/detail/configuration-tab"
import { LiveCard } from "@/components/scans/detail/live-card"
import { NotRefreshed, Outcome } from "@/components/scans/detail/outcome"
import { OverviewTab } from "@/components/scans/detail/overview-tab"
import { ResourcesTab } from "@/components/scans/detail/resources-tab"
import { alertsIn } from "@/components/scans/list/scan-cells"
import { hasEnded, originOf, scanHref, statusOf, TYPES } from "@/components/scans/scan-meta"
import { useScanActions } from "@/components/scans/use-scan-actions"
import { ActionsMenu } from "@/components/shared/actions-menu"
import { ScanStatusBadge } from "@/components/shared/badges"
import { DetailPage, DetailPageFallback } from "@/components/shared/detail-page"
import { PageTabs } from "@/components/shared/page-tabs"
import { useTargetRights } from "@/components/targets/use-target-actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { isApiError } from "@/lib/api/errors"
import type { Project, Scan, ScanOptions, Target } from "@/lib/api/models"
import { useProject } from "@/lib/api/projects"
import { isActive, useScan, useScanOptions, type ScanPath } from "@/lib/api/scans"
import { useProjectTarget } from "@/lib/api/targets"
import { replaceAddress, SCANS_PAGE, type NavItem } from "@/lib/navigation"
import { attacks, reportsAlerts } from "@/lib/scan-settings"
import { chosenSettings, startingSettings } from "@/lib/scan-values"

const BACK = { href: SCANS_PAGE.href, label: "Scans" }

export function ScanPage(path: ScanPath) {
  const { projectId, targetId } = path
  const project = useProject(projectId)
  const target = useProjectTarget({ projectId, id: targetId })
  const options = useScanOptions()
  const scan = useScan(path)

  const queries = [scan, project, target, options]
  // A refresh that is refused means that the access was withdrawn.
  const refused = queries.find(
    ({ error }) => isApiError(error) && [403, 404].includes(error.status),
  )
  const failed = refused ?? queries.find(({ error, data }) => error && !data)
  if (failed || !project.data || !target.data || !options.data || !scan.data) {
    return (
      <DetailPageFallback
        error={failed?.error}
        onRetry={() => queries.forEach(({ error, refetch }) => error && void refetch())}
        back={BACK}
        missing={{
          icon: ScanLine,
          title: "Scan not found",
          description: "It was removed, or you are not a member of its project.",
        }}
      />
    )
  }
  return (
    <React.Suspense>
      <Details
        scan={scan.data}
        project={project.data}
        target={target.data}
        options={options.data}
        readAt={scan.dataUpdatedAt}
        refreshError={scan.error}
      />
    </React.Suspense>
  )
}

function Details({
  scan,
  project,
  target,
  options,
  readAt,
  refreshError,
}: {
  scan: Scan
  project: Project
  target: Target
  options: ScanOptions
  readAt: number
  refreshError: unknown
}) {
  const { dialogs, actionsFor, askStart, askStop, isStarting } = useScanActions()
  const canEdit = useTargetRights(project).canEdit && target.status === "ACTIVE"
  const page = pageOf(scan)
  const balanced = startingSettings(options)
  // What a draft would run with. Afterwards, the frozen configuration says it.
  const settings = chosenSettings(
    { preset: scan.preset, settings: scan.customization ?? balanced },
    options,
  )
  // Nothing can be listed before the end.
  const results = isActive(scan) ? null : scan.summary
  const hasFindings = hasEnded(scan) && reportsAlerts(scan.type)

  return (
    <>
      <DetailPage
        back={BACK}
        icon={TYPES[scan.type].icon}
        title={scan.name}
        description={`${project.name} / ${target.name}`}
        badges={
          <>
            <ScanStatusBadge value={statusOf(scan)} />
            <Badge variant="secondary">{TYPES[scan.type].label}</Badge>
            <Badge variant="outline">{originOf(scan)}</Badge>
          </>
        }
        actions={
          <>
            {hasFindings ? (
              <Button variant="outline" size="sm" asChild>
                <Link
                  href={findingsHref({
                    project: project.id,
                    target: target.id,
                    scan: scan.id,
                  })}
                >
                  <Bug data-icon="inline-start" /> Findings
                </Link>
              </Button>
            ) : null}
            {canEdit ? (
              <>
                <ActionsMenu
                  label={`Actions for ${scan.name}`}
                  actions={actionsFor(scan, canEdit)}
                >
                  <Button variant="outline" size="sm">
                    <MoreHorizontal data-icon="inline-start" /> Manage
                  </Button>
                </ActionsMenu>
                {scan.archivedAt ? null : scan.status === "DRAFT" ? (
                  <Button size="sm" asChild>
                    <Link href={`${scanHref(scan)}/edit`}>
                      <FilePen data-icon="inline-start" /> Finish the draft
                    </Link>
                  </Button>
                ) : scan.status === "READY" ? (
                  <Button size="sm" disabled={isStarting} onClick={() => askStart(scan)}>
                    <Play data-icon="inline-start" /> Start scan
                  </Button>
                ) : null}
              </>
            ) : null}
          </>
        }
      >
        {refreshError ? <NotRefreshed error={refreshError} readAt={readAt} /> : null}
        {isActive(scan) ? (
          <LiveCard
            scan={scan}
            readAt={readAt}
            onStop={
              canEdit && scan.status !== "CANCEL_REQUESTED"
                ? () => askStop(scan)
                : undefined
            }
          />
        ) : null}
        <Outcome scan={scan} canEdit={canEdit} />
        <PageTabs
          page={page}
          counts={{
            resources: results?.resources ?? undefined,
            rules: scan.attackRules?.length,
            alerts: (results && alertsIn(results)) ?? undefined,
          }}
          panels={{
            overview: (
              <OverviewTab
                scan={scan}
                settings={settings}
                project={project}
                target={target}
                onRisk={(risk) =>
                  replaceAddress(`${page.href}?tab=alerts&risk=${risk}`)
                }
              />
            ),
            configuration: (
              <ConfigurationTab
                scan={scan}
                settings={settings}
                balanced={balanced}
                project={project}
              />
            ),
            resources: <ResourcesTab scan={scan} />,
            rules: <AttackRulesTab scan={scan} />,
            alerts: <AlertsTab scan={scan} page={page} />,
            activity: <ActivityTab scan={scan} project={project} />,
          }}
        />
      </DetailPage>
      {dialogs}
    </>
  )
}

const pageOf = (scan: Scan): NavItem => ({
  href: scanHref(scan),
  label: "Scan",
  icon: ScanLine,
  tabs: [
    { id: "overview", label: "Overview", icon: Gauge },
    { id: "configuration", label: "Configuration", icon: Settings2 },
    { id: "resources", label: "Resources", icon: FileSearch },
    { id: "rules", label: "Attack rules", icon: Swords },
    { id: "alerts", label: "ZAP alerts", icon: ShieldAlert },
    { id: "activity", label: "Activity", icon: History },
  ].filter(({ id }) => {
    if (id === "rules" && !attacks(scan.type)) return false
    // A report holds alerts, and nothing of how they were found.
    return !scan.importedAt || !["configuration", "resources", "rules"].includes(id)
  }),
})
