"use client"

import Link from "next/link"
import { useIsFetching, useQueryClient } from "@tanstack/react-query"
import {
  Bug,
  CheckCircle2,
  CheckSquare,
  FolderOpen,
  Loader2,
  Play,
  RefreshCw,
  ScanLine,
  TriangleAlert,
} from "lucide-react"

import { FindingsBySeverity, FindingTrend } from "@/components/dashboard/finding-panels"
import {
  RecentScans,
  ScanOutcomes,
  TargetCoverage,
  useScanFigures,
} from "@/components/dashboard/scan-panels"
import {
  ActiveProjects,
  RecentActivity,
  ScannerAlert,
  ScannerIntegration,
  useActiveProjects,
} from "@/components/dashboard/workspace-panels"
import { newScanHref } from "@/components/scans/scan-meta"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useFindingStats } from "@/lib/api/findings"
import { keys } from "@/lib/api/query"
import { useSession } from "@/lib/auth/session"
import { FINDINGS_PAGE } from "@/lib/navigation"
import { formatRelativeTime } from "@/lib/utils"

const SHOWN_KEYS = [
  keys.projects,
  keys.notifications,
  keys.zap,
  keys.scans,
  keys.findings,
]

export function Dashboard() {
  const { can, user } = useSession()
  const queryClient = useQueryClient()
  // A scan that runs is read every two seconds: that is not a refresh.
  const refreshing =
    useIsFetching({ predicate: ({ queryKey }) => queryKey[0] !== keys.scans[0] }) > 0
  const projects = useActiveProjects()
  const figures = useScanFigures()
  const findings = useFindingStats({})
  const seesZap = can("zap:manage")

  return (
    <div className="dashboard-enter space-y-6">
      <div className="enter-up flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Security Overview</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Operational risk, scan coverage, and work requiring attention
          </p>
          {projects.dataUpdatedAt ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Updated{" "}
              {formatRelativeTime(new Date(projects.dataUpdatedAt).toISOString())}
            </p>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() =>
              SHOWN_KEYS.forEach(
                (queryKey) => void queryClient.invalidateQueries({ queryKey }),
              )
            }
          >
            {refreshing ? (
              <Loader2 className="size-4 animate-spin motion-reduce:animate-none" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Refresh
          </Button>
          {user?.role === "VIEWER" ? null : (
            <Button asChild size="sm">
              <Link href={newScanHref()}>
                <Play className="size-4" /> Start Scan
              </Link>
            </Button>
          )}
        </div>
      </div>

      {seesZap ? <ScannerAlert /> : null}

      <KpiRow>
        <Kpi
          title="Active Projects"
          value={projects.data?.meta.pagination?.total}
          loading={projects.isPending}
          description="Accessible workspace"
          icon={FolderOpen}
          href="/projects"
        />
        <Kpi
          title="Running Scans"
          value={figures.running}
          description="Live executions"
          icon={ScanLine}
          href="/scans?status=running"
        />
        <Kpi
          title="High Severity"
          value={findings.data?.severities.high}
          loading={findings.isPending}
          description="Findings rated by ZAP"
          icon={Bug}
          tone="critical"
          href={`${FINDINGS_PAGE.href}?severity=HIGH`}
        />
        <Kpi
          title="To Review"
          // Nobody can review them yet: that is all of them.
          value={findings.data?.total}
          loading={findings.isPending}
          description="Findings not reviewed"
          icon={CheckSquare}
          tone="warning"
          href={FINDINGS_PAGE.href}
        />
        <Kpi
          title="Failed Scans"
          value={figures.failed}
          description="Or out of time"
          icon={TriangleAlert}
          tone="warning"
          href="/scans?status=failed"
        />
        <Kpi
          title="Scans Completed"
          value={figures.completed}
          description="In your projects"
          icon={CheckCircle2}
          href="/scans?status=completed"
        />
      </KpiRow>

      <Tabs defaultValue="overview" className="enter-left gap-4">
        <TabsList className="max-w-full justify-start overflow-x-auto">
          <TabsTrigger value="overview">Risk Overview</TabsTrigger>
          <TabsTrigger value="scans">Recent Scans</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-5">
            <FindingTrend className="lg:col-span-3" />
            <FindingsBySeverity className="lg:col-span-2" />
          </div>
          <ScanOutcomes {...figures} />
        </TabsContent>
        <TabsContent value="scans">
          <RecentScans />
        </TabsContent>
        <TabsContent value="activity">
          <RecentActivity />
        </TabsContent>
      </Tabs>

      <div className="enter-right grid gap-4 lg:grid-cols-3">
        <TargetCoverage />
        <ScannerIntegration detailed={seesZap} />
        <ActiveProjects />
      </div>
    </div>
  )
}
