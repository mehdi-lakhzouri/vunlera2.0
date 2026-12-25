"use client"

import dynamic from "next/dynamic"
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
  ShieldCheck,
} from "lucide-react"

import {
  PendingApprovals,
  RecentScans,
  ScanOutcomes,
  TargetCoverage,
  useScanFigures,
} from "@/components/dashboard/scan-panels"
import type { FindingStats } from "@/components/dashboard/finding-stats"
import {
  ActiveProjects,
  RecentActivity,
  ScannerAlert,
  ScannerIntegration,
  useActiveProjects,
} from "@/components/dashboard/workspace-panels"
import { newScanHref } from "@/components/scans/scan-meta"
import { Kpi, KpiRow } from "@/components/shared/kpi"
import { Panel } from "@/components/shared/panel"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { keys } from "@/lib/api/query"
import { useSession } from "@/lib/auth/session"
import { formatRelativeTime } from "@/lib/utils"

/** Loaded apart: the chart library is large. */
const RiskTrend = dynamic(
  () => import("@/components/dashboard/risk-charts").then((file) => file.RiskTrend),
  { ssr: false, loading: () => <Skeleton className="h-60 rounded-2xl" /> },
)
const FindingsBySeverity = dynamic(
  () =>
    import("@/components/dashboard/risk-charts").then(
      (file) => file.FindingsBySeverity,
    ),
  { ssr: false, loading: () => <Skeleton className="h-80 rounded-2xl" /> },
)

const SHOWN_KEYS = [keys.projects, keys.notifications, keys.zap, keys.scans]

export function Dashboard({ findings }: { findings: FindingStats | null }) {
  const { can, user } = useSession()
  const queryClient = useQueryClient()
  // A scan that runs is read every two seconds: that is not a refresh.
  const refreshing =
    useIsFetching({ predicate: ({ queryKey }) => queryKey[0] !== keys.scans[0] }) > 0
  const projects = useActiveProjects()
  const figures = useScanFigures()
  const seesZap = can("zap:manage")

  return (
    <div className="dashboard-enter space-y-6">
      <div className="enter-up flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Security Overview
            </h1>
            <Badge variant="outline" className="text-[10px]">
              {findings ? "Live data" : "No finding yet"}
            </Badge>
          </div>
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
          title="Critical Findings"
          value={findings?.criticalFindings}
          description="Current exposure"
          icon={Bug}
          tone="critical"
          href={findings ? "/findings" : undefined}
        />
        <Kpi
          title="Needs Review"
          value={findings?.findingsToReview}
          description="Triage queue"
          icon={CheckSquare}
          tone="warning"
          href={findings ? "/findings" : undefined}
        />
        <Kpi
          title="Pending Approvals"
          value={findings?.pendingApprovals.length}
          description="Awaiting a decision"
          icon={ShieldCheck}
          tone="warning"
          href={findings ? "/active-scan-approvals" : undefined}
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
          <TabsTrigger value="approvals">Pending Approvals</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-5">
            <Panel
              title="Risk Trend"
              description="New findings detected by severity over six months"
              className="lg:col-span-3"
            >
              <RiskTrend data={findings?.riskTrend} />
            </Panel>
            <Panel
              title="Findings by Severity"
              description="Current non-false-positive exposure"
              className="lg:col-span-2"
            >
              <FindingsBySeverity counts={findings?.findingsBySeverity} />
            </Panel>
          </div>
          <ScanOutcomes {...figures} />
        </TabsContent>
        <TabsContent value="scans">
          <RecentScans />
        </TabsContent>
        <TabsContent value="approvals">
          <PendingApprovals findings={findings} />
        </TabsContent>
        <TabsContent value="activity">
          <RecentActivity />
        </TabsContent>
      </Tabs>

      <div className="enter-right grid gap-4 lg:grid-cols-3">
        <TargetCoverage findings={findings} />
        <ScannerIntegration detailed={seesZap} />
        <ActiveProjects findings={findings} />
      </div>
    </div>
  )
}
