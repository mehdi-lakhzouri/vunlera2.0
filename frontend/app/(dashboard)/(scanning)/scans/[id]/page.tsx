"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { FindingDetailSheet } from "@/components/findings/finding-detail-sheet";
import { ScanDetailHeader } from "@/components/scans/detail/scan-detail-header";
import { GenerateReportDialog } from "@/components/reports/generate-report-dialog";
import { useSession } from "@/lib/auth/session";
import { ScanStatusOverview } from "@/components/scans/detail/scan-status-overview";
import { ScanKpiStrip } from "@/components/scans/detail/scan-kpi-strip";
import { ScanActiveCard } from "@/components/scans/detail/scan-active-card";
import { ScanOverviewTab } from "@/components/scans/detail/scan-overview-tab";
import {
  ScanFindingsPanel,
  type FindingViewMode,
} from "@/components/scans/detail/scan-findings-panel";
import { ScanDiscoveredUrlsTab } from "@/components/scans/detail/scan-discovered-urls-tab";
import { ScanTimeline } from "@/components/scans/detail/scan-timeline";
import { ScanLogsViewer } from "@/components/scans/detail/scan-logs-viewer";
import { ScanConfigurationPanel } from "@/components/scans/detail/scan-configuration-panel";
import { ScanDetailSkeleton } from "@/components/scans/detail/scan-detail-skeleton";
import { ScanDetailErrorState } from "@/components/scans/detail/scan-detail-error-state";
import { resolveRiskSummary } from "@/components/scans/detail/scan-risk-meta";
import { projectsApi, scanExecutionsApi } from "@/lib/sample-data";
import type { FindingRisk, ZapFinding } from "@/lib/scanning/types";
import { animations } from "@/lib/ui/animations";
import { cn } from "@/lib/utils";

function TabCount({ value }: { value: number }) {
  if (value <= 0) return null;
  return (
    <Badge variant="secondary" className="ml-1.5 h-4 min-w-4 px-1 text-[10px]">
      {value > 999 ? "999+" : value}
    </Badge>
  );
}

export default function ScanDetailPage() {
  const params = useParams<{ id: string }>();
  const scanId = params.id;
  const router = useRouter();

  const { user } = useSession();
  const canExport = user !== null && user.role !== "VIEWER";
  const [reportOpen, setReportOpen] = React.useState(false);

  const [tab, setTab] = React.useState("overview");
  const [findingView, setFindingView] = React.useState<FindingViewMode>("table");
  const [riskFilter, setRiskFilter] = React.useState<FindingRisk | null>(null);
  const [selectedFinding, setSelectedFinding] =
    React.useState<ZapFinding | null>(null);

  const { data, error, isPending, isFetching, refetch } = useQuery({
    queryKey: ["scanning", "scan", scanId],
    queryFn: async () => {
      const { data: scan } = await scanExecutionsApi.detail(scanId);
      const [logs, findings, plan, project] = await Promise.all([
        scanExecutionsApi.logs(scanId),
        scanExecutionsApi.findings(scanId),
        // Not every scan has one.
        scanExecutionsApi.zapPlan(scanId).catch(() => null),
        projectsApi.detail(scan.projectId),
      ]);
      return {
        scan,
        logs: logs.data,
        logsTruncated: logs.pagination.hasNextPage,
        findings: findings.data,
        plan: plan?.data ?? null,
        projectName: project.data.name,
      };
    },
  });

  const openFindings = React.useCallback((risk?: FindingRisk) => {
    setRiskFilter(risk ?? null);
    setTab("findings");
  }, []);

  const openUrls = React.useCallback(() => setTab("urls"), []);
  const openLogs = React.useCallback(() => setTab("logs"), []);

  if (isPending) return <ScanDetailSkeleton />;

  if (!data) {
    return (
      <ScanDetailErrorState
        error={error}
        onBack={() => router.push("/scans")}
        onRetry={() => void refetch()}
      />
    );
  }

  const { scan, logs, logsTruncated, findings, plan, projectName } = data;
  const riskSummary = resolveRiskSummary(scan.riskSummary, findings);
  const discoveredUrls = scan.discovery?.totalDiscoveredUrls ?? 0;

  return (
    <div className={cn("space-y-6", animations.pageEnter)}>
      <ScanDetailHeader
        scan={scan}
        projectName={projectName}
        refreshing={isFetching}
        onRefresh={() => void refetch()}
        onOpenDiscoveredUrls={() =>
          router.push(`/scans/${scan.id}/discovered-urls`)
        }
        onGenerateReport={
          canExport ? () => setReportOpen(true) : undefined
        }
      />

      <GenerateReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        scope="SCAN"
        findingCount={scan.findingsCount}
      />

      <ScanStatusOverview scan={scan} logs={logs} />

      <ScanKpiStrip
        scan={scan}
        findings={findings}
        onOpenFindings={openFindings}
        onOpenUrls={openUrls}
      />

      <ScanActiveCard scan={scan} />

      <Tabs value={tab} onValueChange={setTab} className="space-y-4">
        <div className="overflow-x-auto">
          <TabsList className="flex h-auto flex-wrap justify-start">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="findings">
              Findings
              <TabCount value={scan.findingsCount} />
            </TabsTrigger>
            <TabsTrigger value="urls">
              Discovered URLs
              <TabCount value={discoveredUrls} />
            </TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="logs">
              Logs
              <TabCount value={logs.length} />
            </TabsTrigger>
            <TabsTrigger value="configuration">Configuration</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="overview" className={animations.tabEnter}>
          <ScanOverviewTab
            scan={scan}
            projectName={projectName}
            logs={logs}
            findings={findings}
            onOpenLogs={openLogs}
            onOpenFindings={() => openFindings()}
            onOpenFinding={setSelectedFinding}
            onOpenUrls={openUrls}
            onOpenSourceScan={(sourceId) => router.push(`/scans/${sourceId}`)}
          />
        </TabsContent>

        <TabsContent value="findings" className={cn("space-y-4", animations.tabEnter)}>
          <ScanFindingsPanel
            findings={findings}
            riskSummary={riskSummary}
            totalCount={scan.findingsCount}
            findingView={findingView}
            onFindingViewChange={setFindingView}
            riskFilter={riskFilter}
            onRiskFilterChange={setRiskFilter}
            onOpen={setSelectedFinding}
          />
        </TabsContent>

        <TabsContent value="urls" className={animations.tabEnter}>
          <ScanDiscoveredUrlsTab
            scanId={scan.id}
            discovery={scan.discovery}
            onOpenFullPage={() =>
              router.push(`/scans/${scan.id}/discovered-urls`)
            }
          />
        </TabsContent>

        <TabsContent value="timeline" className={animations.tabEnter}>
          <ScanTimeline scan={scan} logs={logs} logsTruncated={logsTruncated} />
        </TabsContent>

        <TabsContent value="logs" className={animations.tabEnter}>
          <ScanLogsViewer logs={logs} logsTruncated={logsTruncated} />
        </TabsContent>

        <TabsContent value="configuration" className={animations.tabEnter}>
          <ScanConfigurationPanel scan={scan} plan={plan} />
        </TabsContent>
      </Tabs>

      <FindingDetailSheet
        finding={selectedFinding}
        open={selectedFinding !== null}
        onOpenChange={(open) => !open && setSelectedFinding(null)}
      />
    </div>
  );
}
