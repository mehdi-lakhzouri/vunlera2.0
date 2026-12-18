"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  FindingDetailSheet,
  type FindingAction,
} from "@/components/findings/finding-detail-sheet";
import { ScanDetailHeader } from "@/components/scans/detail/scan-detail-header";
import { GenerateReportDialog } from "@/components/reports/generate-report-dialog";
import { useAuth } from "@/lib/auth/auth-context";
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
import { ApiError } from "@/lib/api/client";
import { findingsApi, projectsApi, scanExecutionsApi } from "@/lib/api/endpoints";
import type {
  FindingRisk,
  ScanExecution,
  ScanLog,
  ZapFinding,
  ZapPlanSnapshot,
} from "@/lib/api/types";
import { TERMINAL_SCAN_STATUSES } from "@/lib/scans/status";
import { animations } from "@/lib/ui/animations";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const LOG_LIMIT = 200;
const FINDINGS_LIMIT = 100;

function errMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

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

  const { user } = useAuth();
  // Exporting requires project write access; the API refuses VIEWERs, so the
  // action is not offered to them.
  const canExport = user?.role === "ADMIN" || user?.role === "PENTESTER";
  const [reportOpen, setReportOpen] = React.useState(false);

  const [scan, setScan] = React.useState<ScanExecution | null>(null);
  const [projectName, setProjectName] = React.useState<string | null>(null);
  const [logs, setLogs] = React.useState<ScanLog[]>([]);
  const [logsTruncated, setLogsTruncated] = React.useState(false);
  const [plan, setPlan] = React.useState<ZapPlanSnapshot | null>(null);
  const [findings, setFindings] = React.useState<ZapFinding[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<unknown>(null);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState("overview");
  const [findingView, setFindingView] = React.useState<FindingViewMode>("table");
  const [riskFilter, setRiskFilter] = React.useState<FindingRisk | null>(null);
  const [selectedFinding, setSelectedFinding] =
    React.useState<ZapFinding | null>(null);

  const load = React.useCallback(async () => {
    // The scan itself is the sole existence gate. Logs, findings, the ZAP plan
    // and the project name are secondary: a failure in any of them must not
    // collapse an existing scan into the error state.
    let loaded: ScanExecution | null = null;
    try {
      const { data } = await scanExecutionsApi.detail(scanId);
      loaded = data;
      setScan(data);
      setLoadError(null);
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }

    if (!loaded) return;
    const current = loaded;

    await Promise.allSettled([
      scanExecutionsApi.logs(scanId, { limit: LOG_LIMIT }).then(({ data, pagination }) => {
        setLogs(data);
        setLogsTruncated(pagination?.hasNextPage ?? false);
      }),
      scanExecutionsApi
        .findings(scanId, { limit: FINDINGS_LIMIT })
        .then(({ data }) => setFindings(data)),
      scanExecutionsApi
        .zapPlan(scanId)
        .then(({ data }) => setPlan(data))
        .catch(() => setPlan(null)),
      projectsApi
        .detail(current.projectId)
        .then(({ data }) => setProjectName(data.name))
        .catch(() => setProjectName(null)),
    ]);
  }, [scanId]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  // Live progress + log polling while the execution is non-terminal.
  React.useEffect(() => {
    if (!scan || TERMINAL_SCAN_STATUSES.has(scan.status)) return;
    const timer = window.setInterval(() => {
      void scanExecutionsApi
        .progress(scan.id)
        .then(({ data }) =>
          setScan((prev) =>
            prev
              ? {
                  ...prev,
                  status: data.status,
                  progress: data.progress,
                  currentPhase: data.currentPhase,
                  statusMessage: data.statusMessage,
                  findingsCount: data.findingsCount,
                  finishedAt: data.finishedAt,
                }
              : prev,
          ),
        )
        .catch(() => undefined);
      void scanExecutionsApi
        .logs(scan.id, { limit: LOG_LIMIT })
        .then(({ data, pagination }) => {
          setLogs(data);
          setLogsTruncated(pagination?.hasNextPage ?? false);
        })
        .catch(() => undefined);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [scan]);

  async function runAction(
    key: string,
    call: () => Promise<unknown>,
    successMessage: string,
    failMessage: string,
  ) {
    setBusy(key);
    try {
      await call();
      toast.success(successMessage);
      void load();
    } catch (error) {
      toast.error(errMessage(error, failMessage));
    } finally {
      setBusy(null);
    }
  }

  async function reviewFinding(
    finding: ZapFinding,
    action: FindingAction,
    reason: string,
  ) {
    setBusy(`${action}:${finding.id}`);
    try {
      const response =
        action === "validate"
          ? await findingsApi.validate(finding.projectId, finding.id, reason)
          : action === "false-positive"
            ? await findingsApi.markFalsePositive(
                finding.projectId,
                finding.id,
                reason,
              )
            : await findingsApi.reopen(finding.projectId, finding.id, reason);
      setFindings((current) =>
        current.map((item) =>
          item.id === response.data.id ? response.data : item,
        ),
      );
      setSelectedFinding((current) =>
        current?.id === response.data.id ? response.data : current,
      );
      toast.success("Finding updated.");
    } catch (error) {
      toast.error(errMessage(error, "Could not update finding."));
    } finally {
      setBusy(null);
    }
  }

  const openFindings = React.useCallback((risk?: FindingRisk) => {
    setRiskFilter(risk ?? null);
    setTab("findings");
  }, []);

  const openUrls = React.useCallback(() => setTab("urls"), []);
  const openLogs = React.useCallback(() => setTab("logs"), []);

  if (loading) return <ScanDetailSkeleton />;

  if (!scan) {
    return (
      <>
        <ScanDetailErrorState
          error={loadError}
          onBack={() => router.push("/scans")}
          onRetry={() => {
            setLoading(true);
            void load();
          }}
        />
      </>
    );
  }

  const canCancel = !TERMINAL_SCAN_STATUSES.has(scan.status);
  const riskSummary = resolveRiskSummary(scan.riskSummary, findings);
  const discoveredUrls = scan.discovery?.totalDiscoveredUrls ?? 0;

  return (
    <div className={cn("space-y-6", animations.pageEnter)}>

      <ScanDetailHeader
        scan={scan}
        projectName={projectName}
        canCancel={canCancel}
        busy={busy}
        onRefresh={load}
        onCancel={() =>
          void runAction(
            "cancel",
            () => scanExecutionsApi.cancel(scan.id),
            "Cancellation requested.",
            "Could not cancel scan.",
          )
        }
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
        projectId={scan.projectId}
        scanId={scan.id}
        findingCount={scan.findingsCount}
      />

      <ScanStatusOverview scan={scan} logs={logs} />

      <ScanKpiStrip
        scan={scan}
        findings={findings}
        onOpenFindings={openFindings}
        onOpenUrls={openUrls}
      />

      <ScanActiveCard
        scan={scan}
        busy={busy}
        onPause={() =>
          void runAction(
            "pause",
            () => scanExecutionsApi.pause(scan.id),
            "Pause requested.",
            "Could not pause scan.",
          )
        }
        onResume={() =>
          void runAction(
            "resume",
            () => scanExecutionsApi.resume(scan.id),
            "Resume requested.",
            "Could not resume scan.",
          )
        }
      />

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
            busy={busy}
            onReview={reviewFinding}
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
        busy={busy}
        onReview={reviewFinding}
      />
    </div>
  );
}
