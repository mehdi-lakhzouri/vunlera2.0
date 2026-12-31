"use client"

import Link from "next/link"
import { useEffect, useRef, type ComponentProps, type ReactNode } from "react"
import { useIsFetching, useQueryClient } from "@tanstack/react-query"
import { motion, useReducedMotion } from "framer-motion"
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
import { cn, formatRelativeTime } from "@/lib/utils"

const SHOWN_KEYS = [
  keys.projects,
  keys.notifications,
  keys.zap,
  keys.scans,
  keys.findings,
]

const entrances = {
  rise: { y: 14 },
  zoom: { y: 8, scale: 0.965 },
  slide: { x: -18 },
  fade: {},
}

/** Each widget enters once, even when its data refreshes in the background. */
function Widget({
  children,
  className,
  entrance = "rise",
  delay = 0,
  scrollDelay = 0,
}: {
  children: ReactNode
  className?: string
  entrance?: keyof typeof entrances
  delay?: number
  scrollDelay?: number
}) {
  const reducedMotion = useReducedMotion()
  const canAnimate = !reducedMotion && typeof IntersectionObserver !== "undefined"
  const mountedAt = useRef(0)
  useEffect(() => {
    mountedAt.current = performance.now()
  }, [])

  return (
    <motion.div
      className={cn("focus-within:opacity-100! focus-within:transform-none!", className)}
      initial={canAnimate ? "hidden" : false}
      whileInView={canAnimate ? "visible" : undefined}
      viewport={{ once: true }}
      variants={{
        hidden: { opacity: 0, ...entrances[entrance] },
        visible: () => {
          // A widget reached by scrolling only waits for its own row.
          const elapsed = (performance.now() - mountedAt.current) / 1000
          return {
            opacity: 1,
            x: 0,
            y: 0,
            scale: 1,
            transition: {
              duration: 0.46,
              delay: Math.max(scrollDelay, delay - elapsed),
              ease: [0.16, 1, 0.3, 1],
            },
          }
        },
      }}
    >
      {children}
    </motion.div>
  )
}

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

  const indicators: ComponentProps<typeof Kpi>[] = [
    {
      title: "Active Projects",
      value: projects.data?.meta.pagination?.total,
      loading: projects.isPending,
      description: "Accessible workspace",
      icon: FolderOpen,
      href: "/projects",
    },
    {
      title: "Running Scans",
      value: figures.running,
      description: "Live executions",
      icon: ScanLine,
      href: "/scans?status=running",
    },
    {
      title: "High Severity",
      value: findings.data?.severities.high,
      loading: findings.isPending,
      description: "Findings rated by ZAP",
      icon: Bug,
      tone: "critical",
      href: `${FINDINGS_PAGE.href}?severity=HIGH`,
    },
    {
      title: "To Review",
      // Nobody can review them yet: that is all of them.
      value: findings.data?.total,
      loading: findings.isPending,
      description: "Findings not reviewed",
      icon: CheckSquare,
      tone: "warning",
      href: FINDINGS_PAGE.href,
    },
    {
      title: "Failed Scans",
      value: figures.failed,
      description: "Or out of time",
      icon: TriangleAlert,
      tone: "warning",
      href: "/scans?status=failed",
    },
    {
      title: "Scans Completed",
      value: figures.completed,
      description: "In your projects",
      icon: CheckCircle2,
      href: "/scans?status=completed",
    },
  ]

  return (
    <div className="space-y-6 motion-reduce:[&_[data-slot=skeleton]]:animate-none">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <Widget>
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
        </Widget>
        <Widget entrance="fade" delay={0.06} className="flex gap-2">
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
        </Widget>
      </div>

      {seesZap ? <ScannerAlert /> : null}

      <KpiRow stagger={false}>
        {indicators.map((indicator, index) => (
          <Widget
            key={indicator.title}
            entrance="zoom"
            delay={0.1 + index * 0.065}
            scrollDelay={index * 0.04}
          >
            <Kpi {...indicator} />
          </Widget>
        ))}
      </KpiRow>

      <Tabs defaultValue="overview" className="gap-4">
        <Widget entrance="fade" delay={0.46}>
          <TabsList className="max-w-full justify-start overflow-x-auto">
            <TabsTrigger value="overview">Risk Overview</TabsTrigger>
            <TabsTrigger value="scans">Recent Scans</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
        </Widget>

        <TabsContent value="overview" className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-5">
            <Widget entrance="slide" delay={0.52} className="lg:col-span-3">
              <FindingTrend className="h-full" />
            </Widget>
            <Widget
              entrance="zoom"
              delay={0.6}
              scrollDelay={0.08}
              className="lg:col-span-2"
            >
              <FindingsBySeverity className="h-full" />
            </Widget>
          </div>
          <Widget delay={0.68}>
            <ScanOutcomes {...figures} />
          </Widget>
        </TabsContent>
        <TabsContent value="scans">
          <Widget entrance="slide">
            <RecentScans />
          </Widget>
        </TabsContent>
        <TabsContent value="activity">
          <Widget entrance="slide">
            <RecentActivity />
          </Widget>
        </TabsContent>
      </Tabs>

      <div className="grid gap-4 lg:grid-cols-3 [&_[data-slot=card]]:h-full">
        <Widget delay={0.76}>
          <TargetCoverage />
        </Widget>
        <Widget delay={0.84} scrollDelay={0.08}>
          <ScannerIntegration detailed={seesZap} />
        </Widget>
        <Widget delay={0.92} scrollDelay={0.16}>
          <ActiveProjects />
        </Widget>
      </div>
    </div>
  )
}
