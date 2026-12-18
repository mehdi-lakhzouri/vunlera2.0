"use client";

import * as React from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bell,
  Bug,
  CheckCircle2,
  CheckSquare,
  Clock,
  FolderOpen,
  Gauge,
  Loader2,
  Play,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Target,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiError } from "@/lib/api/client";
import {
  activeScanApprovalsApi,
  dashboardApi,
  notificationsApi,
  zapApi,
} from "@/lib/api/endpoints";
import type {
  ActiveScanApproval,
  AppNotification,
  DashboardStats,
  FindingRisk,
  ScanExecutionStatus,
  ZapHealth,
} from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-context";
import {
  formatScanStatusLabel,
  SCAN_STATUS_BADGE_CLASS,
} from "@/lib/scans/status";
import { cn } from "@/lib/utils";

const trendConfig = {
  CRITICAL: { label: "Critical", color: "oklch(0.577 0.245 27.325)" },
  HIGH: { label: "High", color: "oklch(0.7 0.2 40)" },
  MEDIUM: { label: "Medium", color: "oklch(0.8 0.2 80)" },
  LOW: { label: "Low", color: "oklch(0.6 0.15 220)" },
  INFO: { label: "Info", color: "oklch(0.6 0 0)" },
} as const;

const RISK_COLORS: Record<FindingRisk, string> = {
  CRITICAL: "oklch(0.577 0.245 27.325)",
  HIGH: "oklch(0.7 0.2 40)",
  MEDIUM: "oklch(0.8 0.2 80)",
  LOW: "oklch(0.6 0.15 220)",
  INFO: "oklch(0.6 0 0)",
};

const RISK_BADGE_CLASS: Record<FindingRisk, string> = {
  CRITICAL:
    "border-red-300 bg-red-50 text-red-600 dark:border-red-500/35 dark:bg-red-500/10 dark:text-red-400",
  HIGH: "border-orange-300 bg-orange-50 text-orange-600 dark:border-orange-500/35 dark:bg-orange-500/10 dark:text-orange-400",
  MEDIUM:
    "border-amber-300 bg-amber-50 text-amber-600 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-400",
  LOW: "border-blue-300 bg-blue-50 text-blue-600 dark:border-blue-500/35 dark:bg-blue-500/10 dark:text-blue-400",
  INFO: "bg-muted text-muted-foreground",
};

const ALERT_CLASS =
  "border-red-400/80 bg-red-50/30 text-red-600 shadow-none [&_a]:text-red-600 [&_a]:decoration-red-600 [&_a]:hover:text-red-700 dark:border-red-500/45 dark:bg-red-500/5 dark:text-red-400 dark:[&_a]:text-red-400 dark:[&_a]:decoration-red-400 dark:[&_a]:hover:text-red-300";

interface KPICardProps {
  title: string;
  value: string | number;
  description: string;
  icon: React.ReactNode;
  variant?: "default" | "critical" | "warning";
  href: string;
}

function KPICard({
  title,
  value,
  description,
  icon,
  variant = "default",
  href,
}: KPICardProps) {
  return (
    <Card
      className={cn(
        "relative overflow-hidden border border-zinc-200/90 bg-card shadow-[0_2px_5px_rgba(0,0,0,0.10)] ring-0 transition-all hover:-translate-y-0.5 hover:shadow-md dark:border-white/10",
        variant === "critical" &&
          "border-red-300/90 dark:border-red-500/35",
        variant === "warning" &&
          "border-amber-300/90 dark:border-amber-500/35",
      )}
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-sm font-medium text-muted-foreground">
            {title}
          </CardTitle>
          <span
            className={cn(
              "rounded-lg bg-zinc-100 p-2 text-zinc-500 dark:bg-white/5 dark:text-zinc-400",
              variant === "critical" &&
                "bg-red-100 text-red-500 dark:bg-red-500/10 dark:text-red-400",
              variant === "warning" &&
                "bg-amber-50 text-amber-500 dark:bg-amber-500/10 dark:text-amber-400",
            )}
          >
            {icon}
          </span>
        </div>
      </CardHeader>
      <CardContent>
        <p
          className={cn(
            "text-2xl font-bold tabular-nums",
            variant === "critical" && "text-red-600 dark:text-red-400",
            variant === "warning" && "text-amber-600 dark:text-amber-400",
          )}
        >
          {value}
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        <Link href={href} className="absolute inset-0" aria-label={title} />
      </CardContent>
    </Card>
  );
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function relativeTime(value: string) {
  const minutes = Math.max(
    0,
    Math.round((Date.now() - new Date(value).getTime()) / 60_000),
  );
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function errorMessage(error: unknown) {
  return error instanceof ApiError
    ? error.message
    : "The dashboard data could not be loaded.";
}

export default function DashboardOverview() {
  const { user } = useAuth();
  const [stats, setStats] = React.useState<DashboardStats | null>(null);
  const [approvals, setApprovals] = React.useState<ActiveScanApproval[]>([]);
  const [notifications, setNotifications] = React.useState<AppNotification[]>([]);
  const [zapHealth, setZapHealth] = React.useState<ZapHealth | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);

  const canCheckZap = user?.role === "ADMIN" || user?.role === "PENTESTER";

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    const [statsResult, approvalsResult, notificationsResult, zapResult] =
      await Promise.allSettled([
        dashboardApi.stats(),
        activeScanApprovalsApi.list({ status: "PENDING" }),
        notificationsApi.list({ limit: 5 }),
        canCheckZap ? zapApi.health() : Promise.resolve(null),
      ]);

    if (statsResult.status === "fulfilled") {
      setStats(statsResult.value.data);
    } else {
      setError(errorMessage(statsResult.reason));
    }
    setApprovals(
      approvalsResult.status === "fulfilled" ? approvalsResult.value.data : [],
    );
    setNotifications(
      notificationsResult.status === "fulfilled"
        ? notificationsResult.value.data
        : [],
    );
    setZapHealth(
      zapResult.status === "fulfilled" && zapResult.value
        ? zapResult.value.data
        : null,
    );
    setLoading(false);
  }, [canCheckZap]);

  React.useEffect(() => {
    // Async API hydration; updates happen after the request settles.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const zapDegraded =
    canCheckZap &&
    (zapHealth?.status === "DOWN" ||
      zapHealth?.activeScanQuarantine?.quarantined);

  return (
    <div className="dashboard-enter space-y-6">
      <div className="enter-up flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">
              Security Overview
            </h1>
            {stats ? (
              <Badge variant="outline" className="hidden text-[10px] sm:inline-flex">
                Live data
              </Badge>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Operational risk, scan coverage, and work requiring attention
          </p>
          {stats ? (
            <p className="mt-1 text-xs text-muted-foreground">
              Updated {relativeTime(stats.generatedAt)}
            </p>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={load} disabled={loading}>
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Refresh
          </Button>
          <Button asChild size="sm">
            <Link href="/scans">
              <Play className="size-4" /> Start Scan
            </Link>
          </Button>
        </div>
      </div>

      {error ? (
        <Alert variant="destructive" className={ALERT_CLASS}>
          <AlertTriangle className="size-4" />
          <AlertTitle>Dashboard unavailable</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button variant="outline" size="sm" onClick={load}>
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {zapDegraded ? (
        <Alert variant="destructive" className={cn("enter-pop", ALERT_CLASS)}>
          <AlertTriangle className="size-4" />
          <AlertTitle>Scanner attention required</AlertTitle>
          <AlertDescription>
            {zapHealth?.activeScanQuarantine?.quarantined
              ? "Active Scan is quarantined until the ZAP baseline is safely restored."
              : (zapHealth?.errorMessage ??
                "OWASP ZAP API is currently unreachable.")}{" "}
            <Link href="/admin/system-health" className="font-medium underline">
              Check system health →
            </Link>
          </AlertDescription>
        </Alert>
      ) : null}

      {loading && !stats ? (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => (
            <Card key={index}>
              <CardContent className="space-y-3 p-4">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-8 w-14" />
                <Skeleton className="h-3 w-20" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : stats ? (
        <>
          <div className="enter-none stagger-pop grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <KPICard
              title="Active Projects"
              value={stats.summary.activeProjects}
              description="Accessible workspace"
              icon={<FolderOpen className="size-4" />}
              href="/projects"
            />
            <KPICard
              title="Running Scans"
              value={stats.summary.runningScans}
              description="Live executions"
              icon={<ScanLine className="size-4" />}
              variant={stats.summary.runningScans > 0 ? "warning" : "default"}
              href="/scans"
            />
            <KPICard
              title="Critical Findings"
              value={stats.summary.criticalFindings}
              description="Current exposure"
              icon={<Bug className="size-4" />}
              variant={stats.summary.criticalFindings > 0 ? "critical" : "default"}
              href="/findings"
            />
            <KPICard
              title="Needs Review"
              value={stats.summary.findingsToReview}
              description="Triage queue"
              icon={<CheckSquare className="size-4" />}
              variant={stats.summary.findingsToReview > 0 ? "warning" : "default"}
              href="/findings"
            />
            <KPICard
              title="Pending Approvals"
              value={approvals.length}
              description="Awaiting a decision"
              icon={<ShieldCheck className="size-4" />}
              variant={approvals.length > 0 ? "warning" : "default"}
              href="/active-scan-approvals"
            />
            <KPICard
              title="Scans Completed"
              value={stats.summary.completedScans30d}
              description="Last 30 days"
              icon={<CheckCircle2 className="size-4" />}
              href="/scans"
            />
          </div>

          <Tabs defaultValue="overview" className="enter-left space-y-4">
            <TabsList className="max-w-full overflow-x-auto">
              <TabsTrigger value="overview">Risk Overview</TabsTrigger>
              <TabsTrigger value="scans">Recent Scans</TabsTrigger>
              <TabsTrigger value="approvals">Pending Approvals</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-5">
                <Card className="lg:col-span-3">
                  <CardHeader>
                    <CardTitle className="text-base">Risk Trend</CardTitle>
                    <CardDescription>
                      New findings detected by severity over six months
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ChartContainer config={trendConfig} className="h-[240px]">
                      <BarChart data={stats.riskTrend} accessibilityLayer>
                        <CartesianGrid vertical={false} className="stroke-border" />
                        <XAxis dataKey="month" tickLine={false} axisLine={false} />
                        <YAxis tickLine={false} axisLine={false} allowDecimals={false} />
                        <ChartTooltip content={<ChartTooltipContent />} />
                        <ChartLegend content={<ChartLegendContent />} />
                        <Bar dataKey="CRITICAL" stackId="risk" fill="var(--color-CRITICAL)" />
                        <Bar dataKey="HIGH" stackId="risk" fill="var(--color-HIGH)" />
                        <Bar dataKey="MEDIUM" stackId="risk" fill="var(--color-MEDIUM)" />
                        <Bar dataKey="LOW" stackId="risk" fill="var(--color-LOW)" />
                        <Bar dataKey="INFO" stackId="risk" fill="var(--color-INFO)" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ChartContainer>
                  </CardContent>
                </Card>

                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle className="text-base">Findings by Severity</CardTitle>
                    <CardDescription>Current non-false-positive exposure</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ChartContainer config={trendConfig} className="h-[170px]">
                      <PieChart accessibilityLayer>
                        <Pie
                          data={stats.findingsBySeverity}
                          cx="50%"
                          cy="50%"
                          innerRadius={45}
                          outerRadius={72}
                          dataKey="count"
                          nameKey="risk"
                        >
                          {stats.findingsBySeverity.map((entry) => (
                            <Cell key={entry.risk} fill={RISK_COLORS[entry.risk]} />
                          ))}
                        </Pie>
                        <ChartTooltip content={<ChartTooltipContent nameKey="risk" />} />
                      </PieChart>
                    </ChartContainer>
                    <div className="mt-3 space-y-1.5">
                      {stats.findingsBySeverity.map((entry) => (
                        <div key={entry.risk} className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2">
                            <span className="size-2.5 rounded-full" style={{ backgroundColor: RISK_COLORS[entry.risk] }} />
                            <span className="text-muted-foreground">
                              {trendConfig[entry.risk].label}
                            </span>
                          </div>
                          <span className="font-medium tabular-nums">{entry.count}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base">30-day scan outcomes</CardTitle>
                      <CardDescription>Terminal execution reliability</CardDescription>
                    </div>
                    <Badge variant="outline" className="text-xs">
                      {stats.scanOutcomes.successRate}% success rate
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="grid gap-3 sm:grid-cols-3">
                  <Outcome label="Completed" value={stats.scanOutcomes.completed} className="text-green-600" />
                  <Outcome label="Failed / timeout" value={stats.scanOutcomes.failed} className="text-red-600" />
                  <Outcome label="Cancelled" value={stats.scanOutcomes.cancelled} className="text-muted-foreground" />
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="scans">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-4">
                  <div>
                    <CardTitle className="text-base">Recent Scans</CardTitle>
                    <CardDescription>Latest accessible executions</CardDescription>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/scans">View all <ArrowRight className="size-3" /></Link>
                  </Button>
                </CardHeader>
                <CardContent>
                  {stats.recentScans.length === 0 ? (
                    <EmptyRow icon={<ScanLine className="size-5" />} text="No scan has been launched yet." />
                  ) : (
                    <div className="space-y-3">
                      {stats.recentScans.map((scan) => (
                        <Link
                          key={scan.id}
                          href={`/scans/${scan.id}`}
                          className="flex flex-col gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-medium">{scan.project.name}</span>
                              <ScanBadge status={scan.status} />
                            </div>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {scan.target.name} · {scan.profileName} · {scan.findingsCount} findings
                            </p>
                          </div>
                          {!(["COMPLETED", "FAILED", "CANCELLED", "TIMEOUT"] as ScanExecutionStatus[]).includes(scan.status) ? (
                            <div className="w-full sm:w-28">
                              <Progress value={scan.progress} className="h-1.5" />
                              <p className="mt-1 text-center text-xs text-muted-foreground">{scan.progress}%</p>
                            </div>
                          ) : null}
                          <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                            <Clock className="size-3" /> {formatDate(scan.startedAt ?? scan.queuedAt)}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="approvals">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-4">
                  <div>
                    <CardTitle className="text-base">Pending Approvals</CardTitle>
                    <CardDescription>Protected active scans awaiting a decision</CardDescription>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/active-scan-approvals">Review all <ArrowRight className="size-3" /></Link>
                  </Button>
                </CardHeader>
                <CardContent>
                  {approvals.length === 0 ? (
                    <EmptyRow icon={<ShieldCheck className="size-5" />} text="No pending approval." />
                  ) : (
                    <div className="space-y-3">
                      {approvals.slice(0, 6).map((approval) => (
                        <Link
                          key={approval.id}
                          href="/active-scan-approvals"
                          className="flex items-center gap-4 rounded-lg border border-yellow-500/30 bg-yellow-500/5 p-3 transition-colors hover:bg-yellow-500/10"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="truncate text-sm font-medium">
                                {approval.target?.name ?? "Protected scan"}
                              </span>
                              <Badge variant="outline" className="border-amber-300 bg-amber-50 text-xs text-amber-600 dark:border-amber-500/35 dark:bg-amber-500/10 dark:text-amber-400">
                                {approval.riskLevel ?? "Review"}
                              </Badge>
                            </div>
                            <p className="mt-0.5 truncate text-xs text-muted-foreground">
                              {approval.scope?.name ?? "No scope"} · {approval.policyName ?? "Active Scan"} · {approval.candidateCount} candidates
                            </p>
                          </div>
                          <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(approval.requestedAt)}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="activity">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-4">
                  <div>
                    <CardTitle className="text-base">Recent Activity</CardTitle>
                    <CardDescription>Latest notifications from your workspace</CardDescription>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href="/notifications">View all <ArrowRight className="size-3" /></Link>
                  </Button>
                </CardHeader>
                <CardContent>
                  {notifications.length === 0 ? (
                    <EmptyRow icon={<Bell className="size-5" />} text="No recent notification." />
                  ) : (
                    <div className="space-y-3">
                      {notifications.map((notification) => (
                        <Link
                          href="/notifications"
                          key={notification.id}
                          className={cn(
                            "flex items-start gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/30",
                            !notification.isRead && "border-primary/25 bg-primary/5",
                          )}
                        >
                          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                            <Bell className="size-4 text-muted-foreground" />
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-medium">{notification.title}</span>
                              {!notification.isRead ? <span className="size-1.5 shrink-0 rounded-full bg-primary" /> : null}
                            </div>
                            <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{notification.message}</p>
                          </div>
                          <span className="shrink-0 text-xs text-muted-foreground">{relativeTime(notification.createdAt)}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>

          <div className="enter-right grid gap-4 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Gauge className="size-4 text-muted-foreground" /> Target Coverage
                </CardTitle>
                <CardDescription>Completed scans in the last 30 days</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <p className="text-3xl font-semibold tabular-nums">{stats.coverage.percentage}%</p>
                    <p className="text-xs text-muted-foreground">
                      {stats.coverage.scannedTargets30d} of {stats.coverage.activeTargets} active targets
                    </p>
                  </div>
                  <Target className="size-8 text-muted-foreground/50" />
                </div>
                <Progress value={stats.coverage.percentage} className="h-2" />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <StatPill label="All targets" value={stats.coverage.totalTargets} />
                  <StatPill label="Healthy" value={stats.coverage.healthyTargets} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Activity className="size-4 text-muted-foreground" /> Scanner Integration
                </CardTitle>
                <CardDescription>OWASP ZAP operational readiness</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {canCheckZap ? (
                  <>
                    <div className="flex items-center justify-between gap-3 rounded-lg border p-3">
                      <div className="flex items-center gap-3">
                        <span className={cn("size-2.5 rounded-full", zapHealth?.status === "UP" ? "bg-green-500" : "bg-red-500")} />
                        <div>
                          <p className="text-sm font-medium">ZAP API</p>
                          <p className="text-xs text-muted-foreground">
                            {zapHealth?.status === "UP"
                              ? `${zapHealth.latencyMs}ms latency`
                              : (zapHealth?.errorMessage ?? "Health check unavailable")}
                          </p>
                        </div>
                      </div>
                      <Badge variant="outline" className={cn("text-xs", zapHealth?.status === "UP" ? "border-green-500/30 bg-green-500/10 text-green-600" : "border-red-500/30 bg-red-500/10 text-red-600")}>
                        {zapHealth?.status ?? "UNKNOWN"}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-muted-foreground">Active Scan guard</span>
                      <span className={zapHealth?.activeScanQuarantine?.quarantined ? "text-yellow-600" : "text-green-600"}>
                        {zapHealth?.activeScanQuarantine?.quarantined
                          ? "Quarantined"
                          : zapHealth?.status === "UP"
                            ? "Ready"
                            : "Blocked"}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
                    Scanner health is available to operators and administrators.
                  </p>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between gap-4">
                <div>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FolderOpen className="size-4 text-muted-foreground" /> Active Projects
                  </CardTitle>
                  <CardDescription>Recently updated workspaces</CardDescription>
                </div>
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/projects">All <ArrowRight className="size-3" /></Link>
                </Button>
              </CardHeader>
              <CardContent>
                {stats.activeProjects.length === 0 ? (
                  <EmptyRow icon={<FolderOpen className="size-5" />} text="No active project." compact />
                ) : (
                  <div className="space-y-3">
                    {stats.activeProjects.map((project) => (
                      <div key={project.id} className="flex items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <Link href={`/projects/${project.id}`} className="block truncate text-sm font-medium hover:underline">
                            {project.name}
                          </Link>
                          <p className="text-xs text-muted-foreground">
                            {project.targetCount} targets · {project.findingsCount} findings
                          </p>
                        </div>
                        <Badge variant="outline" className={cn("text-[10px]", project.riskLevel ? RISK_BADGE_CLASS[project.riskLevel] : "bg-muted text-muted-foreground")}>
                          {project.riskLevel ?? "CLEAR"}
                        </Badge>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      ) : null}
    </div>
  );
}

function ScanBadge({ status }: { status: ScanExecutionStatus }) {
  return (
    <Badge variant="outline" className={cn("text-[10px]", SCAN_STATUS_BADGE_CLASS[status])}>
      {formatScanStatusLabel(status)}
    </Badge>
  );
}

function Outcome({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div className="rounded-lg border bg-muted/20 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", className)}>{value}</p>
    </div>
  );
}

function StatPill({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between rounded-lg bg-muted/50 px-2.5 py-2">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium tabular-nums">{value}</span>
    </div>
  );
}

function EmptyRow({ icon, text, compact = false }: { icon: React.ReactNode; text: string; compact?: boolean }) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed text-center text-muted-foreground", compact ? "py-6" : "py-10")}>
      {icon}
      <p className="mt-2 text-sm">{text}</p>
    </div>
  );
}
