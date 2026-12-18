"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowLeft,
  Copy,
  Globe,
  Info,
  KeyRound,
  Layers3,
  Loader2,
  Plug,
  Plus,
  RefreshCw,
  Route,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import {
  authProfilesApi,
  scanExecutionsApi,
  scanProfilesApi,
  scopesApi,
  targetsApi,
  zapApi,
} from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth/auth-context";
import type {
  AuthProfile,
  ScanConfigOverrides,
  ScanExecution,
  ScanProfile,
  Scope,
  Target,
  ZapHealth,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { animations } from "@/lib/ui/animations";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AuthProfilesPanel } from "@/components/targets/target-detail/auth-profiles-panel";
import {
  CreateScopeDialog,
  ScopePanel,
} from "@/components/targets/target-detail/scope-management";
import { ActiveScanPreviewPanel } from "@/components/active-scan/active-scan-preview-wizard";
import {
  EMPTY_AUTH_SELECTION,
  isAuthSelectionVerified,
  type AuthScanSelection as AuthScanSelectorState,
} from "@/components/scans/auth-scan-selector";
import {
  LatestScansPanel,
  ScanLaunchPanel,
} from "@/components/targets/target-detail/scan-panels";
import {
  ActionPanel,
  AllowedHosts,
  EmptyScopes,
  InfoRow,
  ReadinessItem,
  SectionHeading,
  StatCard,
  TargetDetailSkeleton,
  UrlBlock,
} from "@/components/targets/target-detail/shared-ui";
import {
  HEALTH_BADGE,
  type ScanReadinessItem,
  errMessage,
  formatDate,
  isScanActive,
  shortLabel,
} from "@/components/targets/target-detail/utils";

export default function TargetDetailPage() {
  const params = useParams<{ id: string }>();
  const targetId = params.id;
  const router = useRouter();
  const { user } = useAuth();

  const [target, setTarget] = React.useState<Target | null>(null);
  const [scopes, setScopes] = React.useState<Scope[]>([]);
  const [scanProfiles, setScanProfiles] = React.useState<ScanProfile[]>([]);
  const [authProfiles, setAuthProfiles] = React.useState<AuthProfile[]>([]);
  const [latestScans, setLatestScans] = React.useState<ScanExecution[]>([]);
  const [zapHealth, setZapHealth] = React.useState<ZapHealth | null>(null);
  const [selectedScopeId, setSelectedScopeId] = React.useState("");
  const [selectedProfileId, setSelectedProfileId] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [healthBusy, setHealthBusy] = React.useState(false);
  const [zapBusy, setZapBusy] = React.useState(false);
  const [scanBusy, setScanBusy] = React.useState(false);
  const [authLoading, setAuthLoading] = React.useState(false);
  const [authSelection, setAuthSelection] =
    React.useState<AuthScanSelectorState>(EMPTY_AUTH_SELECTION);

  const load = React.useCallback(async () => {
    setLoading(true);
    let targetLoaded = false;
    try {
      const { data } = await targetsApi.detail(targetId);
      setTarget(data);
      targetLoaded = true;
    } catch (error) {
      toast.error(errMessage(error, "Failed to load target."));
    } finally {
      setLoading(false);
    }

    if (!targetLoaded) return;

    setAuthLoading(true);
    await Promise.allSettled([
      scopesApi.list(targetId, { limit: 100 }).then(({ data }) => {
        setScopes(data);
        setSelectedScopeId((current) => {
          const active = data.filter((scope) => scope.status === "ACTIVE");
          return active.some((scope) => scope.id === current)
            ? current
            : (active[0]?.id ?? "");
        });
      }),
      scanProfilesApi.list({ launchable: true }).then(({ data }) => {
        setScanProfiles(data);
        setSelectedProfileId((current) =>
          data.some((profile) => profile.id === current)
            ? current
            : (data[0]?.id ?? ""),
        );
      }),
      scanExecutionsApi
        .listForTarget(targetId, { limit: 5 })
        .then(({ data }) => setLatestScans(data)),
      authProfilesApi
        .list({ targetId, status: "ACTIVE" })
        .then(({ data }) => setAuthProfiles(data))
        .catch(() => setAuthProfiles([]))
        .finally(() => setAuthLoading(false)),
      zapApi
        .health()
        .then(({ data }) => setZapHealth(data))
        .catch(() => setZapHealth(null)),
    ]);
  }, [targetId]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial async data load
    void load();
  }, [load]);

  const reloadScopes = React.useCallback(async () => {
    const response = await scopesApi.list(targetId, { limit: 100 });
    setScopes(response.data);
  }, [targetId]);

  const reloadAuthProfiles = React.useCallback(async () => {
    const response = await authProfilesApi.list({ targetId, status: "ACTIVE" });
    setAuthProfiles(response.data);
  }, [targetId]);

  const hasActiveScan = latestScans.some((scan) => isScanActive(scan.status));
  React.useEffect(() => {
    if (!hasActiveScan) return;
    const timer = window.setInterval(() => {
      void scanExecutionsApi
        .listForTarget(targetId, { limit: 5 })
        .then(({ data }) => setLatestScans(data))
        .catch(() => undefined);
    }, 4000);
    return () => window.clearInterval(timer);
  }, [hasActiveScan, targetId]);

  async function healthCheck() {
    setHealthBusy(true);
    const id = toast.loading("Running health check...");
    try {
      const { data } = await targetsApi.healthCheck(targetId);
      toast.success(
        `Target is ${data.status} (HTTP ${data.httpStatus ?? "-"}, ${data.latencyMs}ms).`,
        { id },
      );
      void load();
    } catch (error) {
      toast.error(
        error instanceof ApiError && error.code === "CHECK_TIMEOUT"
          ? "Health check timed out."
          : errMessage(error, "Health check failed."),
        { id },
      );
      // Timeout attempts are persisted as DOWN by the backend.
      void load();
    } finally {
      setHealthBusy(false);
    }
  }

  async function connectivityCheck() {
    setZapBusy(true);
    const id = toast.loading("Asking ZAP to reach the target...");
    try {
      const { data } = await targetsApi.zapConnectivityCheck(targetId);
      toast.success(`ZAP reached ${data.targetUrl} (${data.status}).`, { id });
    } catch (error) {
      const message =
        error instanceof ApiError && error.code === "ZAP_UNAVAILABLE"
          ? "ZAP daemon is unavailable. Check the ZAP VM and backend ZAP config."
          : error instanceof ApiError && error.code === "TARGET_UNREACHABLE"
            ? "ZAP is up, but it couldn't reach the target. Check the target is running and its ZAP-facing URL."
            : error instanceof ApiError && error.code === "CHECK_TIMEOUT"
              ? "Connectivity check timed out (target or ZAP took too long)."
              : errMessage(error, "Connectivity check failed.");
      toast.error(message, { id });
    } finally {
      setZapBusy(false);
    }
  }

  async function startPassiveScan(overrides?: ScanConfigOverrides) {
    if (!target || !selectedScopeId || !selectedProfileId) return;
    if (
      authSelection.mode === "PROFILE" &&
      !isAuthSelectionVerified(authSelection)
    ) {
      toast.error("Run Test Authentication successfully before launch.");
      return;
    }
    setScanBusy(true);
    const id = toast.loading(
      authSelection.mode === "PROFILE"
        ? "Queueing authenticated passive scan..."
        : "Queueing passive safe scan...",
    );
    try {
      const { data } = await scanExecutionsApi.create({
        targetId: target.id,
        scopeId: selectedScopeId,
        scanProfileId: selectedProfileId,
        ...(authSelection.mode === "PROFILE"
          ? { authProfileVersionId: authSelection.versionId }
          : {}),
        ...(overrides ? { overrides } : {}),
      });
      toast.success(
        authSelection.mode === "PROFILE"
          ? "Authenticated passive scan queued."
          : "Passive safe scan queued.",
        { id },
      );
      router.push(`/scans/${data.id}`);
    } catch (error) {
      toast.error(errMessage(error, "Could not start scan."), { id });
    } finally {
      setScanBusy(false);
    }
  }

  async function copyUrl(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast.success(`${label} copied.`);
    } catch {
      toast.error("Could not copy URL.");
    }
  }

  if (loading) return <TargetDetailSkeleton />;

  if (!target) {
    return (
      <div className="flex min-h-80 items-center justify-center">
        <div className="flex max-w-md flex-col items-center gap-3 text-center">
          <div className="rounded-2xl bg-muted p-3 text-muted-foreground">
            <ShieldAlert className="size-7" />
          </div>
          <div>
            <p className="font-medium">Target not found</p>
            <p className="text-sm text-muted-foreground">
              The target may have been removed or your access changed.
            </p>
          </div>
          <Button variant="outline" onClick={() => router.push("/targets")}>
            <ArrowLeft className="size-4" />
            Back to targets
          </Button>
        </div>
      </div>
    );
  }

  const activeScopes = scopes.filter((scope) => scope.status === "ACTIVE");
  const warningScopes = scopes.filter(
    (scope) => scope.lastValidationStatus === "WARNING",
  );
  const failedScopes = scopes.filter(
    (scope) => scope.lastValidationStatus === "FAILED",
  );
  const validationReady = scopes.length
    ? Math.round(
        (scopes.filter((scope) =>
          ["PASSED", "WARNING"].includes(scope.lastValidationStatus ?? ""),
        ).length /
          scopes.length) *
          100,
      )
    : 0;
  const primaryHost = target.allowedHosts.find((host) => host.isPrimary);
  const zapUrl = target.zapTargetUrl ?? target.publicBaseUrl;
  const selectedScope = activeScopes.find(
    (scope) => scope.id === selectedScopeId,
  );
  const selectedProfile = scanProfiles.find(
    (profile) => profile.id === selectedProfileId,
  );
  const canLaunch = user?.role !== "VIEWER";
  const zapReady = zapHealth?.status === "UP";
  const zapReadinessDetail = zapReady
    ? zapHealth?.version
      ? `v${zapHealth.version}`
      : "API reachable"
    : (zapHealth?.errorMessage ?? "API not reachable");
  const readiness: ScanReadinessItem[] = [
    {
      label: "Target is active",
      ready: target.status === "ACTIVE",
      detail: target.status,
    },
    {
      label: "Target health is up",
      ready: target.lastHealthStatus === "UP",
      detail: target.lastHealthStatus,
    },
    {
      label: "Active scope selected",
      ready: Boolean(selectedScope),
      detail: selectedScope?.name ?? "No active scope",
    },
    {
      label: "ZAP is reachable",
      ready: zapReady,
      detail: zapReadinessDetail,
    },
    {
      label: "Passive profile selected",
      ready: Boolean(selectedProfile?.launchable),
      detail: selectedProfile?.name ?? "No launchable profile",
    },
    {
      label: "User can launch scans",
      ready: canLaunch,
      detail: user?.role ?? "Unknown",
    },
  ];
  const readyToScan = readiness.every((item) => item.ready);

  return (
    <TooltipProvider>
      <div className={cn("space-y-6", animations.pageEnter)}>
        <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 gap-3">
            <Button
              variant="ghost"
              size="icon-sm"
              className="mt-1 shrink-0"
              onClick={() => router.push("/targets")}
            >
              <ArrowLeft className="size-4" />
            </Button>
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="max-w-3xl truncate text-2xl font-semibold tracking-tight">
                  {target.name}
                </h1>
                <Badge variant="outline" className="capitalize">
                  {shortLabel(target.environment)}
                </Badge>
                <Badge variant="outline" className="capitalize">
                  {shortLabel(target.type)}
                </Badge>
                <Popover>
                  <PopoverTrigger asChild>
                    <Badge
                      variant="outline"
                      className={cn(
                        "capitalize cursor-pointer select-none flex items-center gap-1",
                        animations.colorTransition,
                        animations.buttonPress,
                        "hover:bg-muted/60",
                        HEALTH_BADGE[target.lastHealthStatus],
                      )}
                    >
                      <span>Health: {target.lastHealthStatus}</span>
                      <Info className="size-3 opacity-70" />
                    </Badge>
                  </PopoverTrigger>
                  <PopoverContent className="w-80 p-4" align="start">
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <h4 className="font-semibold leading-none text-foreground">
                          Target Diagnostics
                        </h4>
                        <p className="text-xs text-muted-foreground">
                          Latest automated and manual check parameters.
                        </p>
                      </div>
                      <Separator />
                      <div className="grid grid-cols-3 gap-y-2 text-xs">
                        <span className="text-muted-foreground col-span-1">
                          Status:
                        </span>
                        <span className="font-semibold col-span-2 capitalize">
                          {target.lastHealthStatus}
                        </span>
                        <span className="text-muted-foreground col-span-1">
                          Checked URL:
                        </span>
                        <span
                          className="font-mono truncate col-span-2"
                          title={target.publicBaseUrl}
                        >
                          {target.publicBaseUrl}
                        </span>
                        <span className="text-muted-foreground col-span-1">
                          Last Check:
                        </span>
                        <span className="col-span-2">
                          {formatDate(target.lastHealthCheckedAt)}
                        </span>
                      </div>
                      {target.lastHealthStatus === "DOWN" && (
                        <div className="rounded-lg bg-destructive/10 p-2 text-xs text-destructive flex items-start gap-2">
                          <ShieldAlert className="size-3.5 mt-0.5 shrink-0" />
                          <p>
                            Verify target host VM is active and reachable via
                            standard ports.
                          </p>
                        </div>
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
              <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span className="max-w-full truncate font-mono">
                  {target.publicBaseUrl}
                </span>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={() =>
                        copyUrl(target.publicBaseUrl, "Public URL")
                      }
                    >
                      <Copy className="size-3.5" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Copy public URL</TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={healthBusy}
              className={animations.buttonPress}
              onClick={healthCheck}
            >
              {healthBusy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RefreshCw className="size-4" />
              )}
              Health check
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={zapBusy}
              className={animations.buttonPress}
              onClick={connectivityCheck}
            >
              {zapBusy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Plug className="size-4" />
              )}
              ZAP connectivity
            </Button>
            <Button
              size="sm"
              className={animations.buttonPress}
              onClick={() => setCreateOpen(true)}
            >
              <Plus className="size-4" />
              New scope
            </Button>
          </div>
        </header>

        {target.status === "ARCHIVED" && (
          <Alert className={animations.alertEnter}>
            <Archive className="size-4" />
            <AlertTitle>Archived target</AlertTitle>
            <AlertDescription>
              This target is preserved for reference. Restore it before new
              validation or check work.
            </AlertDescription>
          </Alert>
        )}
        {target.lastHealthStatus === "DOWN" && (
          <Alert className={cn("border-destructive/40", animations.alertEnter)}>
            <ShieldAlert className="size-4" />
            <AlertTitle>Target health is down</AlertTitle>
            <AlertDescription>
              The last backend health-check failed. Verify the VM IP, exposed
              port, and whether the target is reachable from Windows.
            </AlertDescription>
          </Alert>
        )}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            icon={<Activity className="size-4" />}
            label="Health"
            value={target.lastHealthStatus}
            detail={`Last checked: ${formatDate(target.lastHealthCheckedAt)}`}
            className={cn(animations.cardEnter, animations.stagger[0])}
          />
          <StatCard
            icon={<Layers3 className="size-4" />}
            label="Active scopes"
            value={`${activeScopes.length}/${scopes.length}`}
            detail={`${warningScopes.length} warning, ${failedScopes.length} failed`}
            className={cn(animations.cardEnter, animations.stagger[1])}
          />
          <StatCard
            icon={<ShieldCheck className="size-4" />}
            label="Validation"
            value={`${validationReady}%`}
            detail="Passed or warning scopes"
            className={cn(animations.cardEnter, animations.stagger[2])}
          />
          <StatCard
            icon={<Globe className="size-4" />}
            label="Allowed hosts"
            value={String(target.allowedHosts.length)}
            detail={primaryHost?.host ?? "No primary host"}
            className={cn(animations.cardEnter, animations.stagger[3])}
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,0.95fr)_minmax(360px,1fr)]">
          <ScanLaunchPanel
            readiness={readiness}
            activeScopes={activeScopes}
            profiles={scanProfiles}
            authProfiles={authProfiles}
            authLoading={authLoading}
            authSelection={authSelection}
            onAuthSelectionChange={setAuthSelection}
            selectedScopeId={selectedScopeId}
            selectedProfileId={selectedProfileId}
            onScopeChange={setSelectedScopeId}
            onProfileChange={setSelectedProfileId}
            ready={readyToScan}
            busy={scanBusy}
            onStart={startPassiveScan}
            zapHealth={zapHealth}
            target={target}
          />
          <LatestScansPanel
            scans={latestScans}
            onOpen={(id) => router.push(`/scans/${id}`)}
            onOpenAll={() => router.push("/scans")}
          />
        </div>

        <ActiveScanPreviewPanel
          target={target}
          activeScopes={activeScopes}
          authProfiles={authProfiles}
          authLoading={authLoading}
          initialScopeId={selectedScopeId}
          canCreate={canLaunch}
        />

        <Tabs defaultValue="overview" className="space-y-4">
          <TabsList className="w-full justify-start overflow-x-auto sm:w-fit">
            <TabsTrigger value="overview">
              <Route className="size-4" />
              Overview
            </TabsTrigger>
            <TabsTrigger value="scopes">
              <Layers3 className="size-4" />
              Scopes
            </TabsTrigger>
            <TabsTrigger value="auth-profiles">
              <KeyRound className="size-4" />
              Auth Profiles
            </TabsTrigger>
            <TabsTrigger value="checks">
              <Activity className="size-4" />
              Checks
            </TabsTrigger>
          </TabsList>
          <TabsContent
            value="overview"
            className={cn("space-y-4", animations.tabEnter)}
          >
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.72fr)]">
              <section
                className={cn(
                  "rounded-2xl border bg-background/70 p-5",
                  animations.sectionEnter,
                )}
              >
                <SectionHeading
                  title="Target profile"
                  description="Canonical target data used by the backend and scope rules."
                />
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <InfoRow label="Status" value={target.status} />
                  <InfoRow label="Environment" value={target.environment} />
                  <InfoRow
                    label="Type"
                    value={target.type.replaceAll("_", " ")}
                  />
                  <InfoRow
                    label="Created"
                    value={formatDate(target.createdAt)}
                  />
                  <InfoRow
                    label="Updated"
                    value={formatDate(target.updatedAt)}
                  />
                  <InfoRow
                    label="Archived"
                    value={formatDate(target.archivedAt)}
                  />
                </div>
              </section>
              <section
                className={cn(
                  "rounded-2xl border bg-background/70 p-5",
                  animations.sectionEnter,
                  animations.stagger[1],
                )}
              >
                <SectionHeading
                  title="Network routes"
                  description="Browser URL and ZAP URL can differ in VM/Docker labs."
                />
                <div className="mt-4 space-y-4">
                  <UrlBlock
                    label="Browser URL"
                    value={target.publicBaseUrl}
                    onCopy={() => copyUrl(target.publicBaseUrl, "Browser URL")}
                  />
                  <UrlBlock
                    label="ZAP target URL"
                    value={zapUrl}
                    onCopy={() => copyUrl(zapUrl, "ZAP target URL")}
                  />
                  <Separator />
                  <AllowedHosts hosts={target.allowedHosts} />
                </div>
              </section>
            </div>
          </TabsContent>
          <TabsContent
            value="scopes"
            className={cn("space-y-4", animations.tabEnter)}
          >
            <section
              className={cn(
                "rounded-2xl border bg-background/70 p-5",
                animations.sectionEnter,
              )}
            >
              <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <SectionHeading
                  title="Scope readiness"
                  description="Active validated scopes become reusable boundaries for future scans."
                />
                <Button
                  size="sm"
                  className={animations.buttonPress}
                  onClick={() => setCreateOpen(true)}
                >
                  <Plus className="size-4" />
                  New scope
                </Button>
              </div>
              <div className="mt-4 space-y-3">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-muted-foreground">
                    Validation coverage
                  </span>
                  <span className="font-medium">{validationReady}%</span>
                </div>
                <Progress
                  value={validationReady}
                  className={animations.progressTransition}
                />
                <div className="grid gap-2 text-sm sm:grid-cols-3">
                  <ReadinessItem label="Active" value={activeScopes.length} />
                  <ReadinessItem
                    label="Warnings"
                    value={warningScopes.length}
                  />
                  <ReadinessItem label="Failed" value={failedScopes.length} />
                </div>
              </div>
            </section>
            {scopes.length === 0 ? (
              <EmptyScopes onCreate={() => setCreateOpen(true)} />
            ) : (
              <div className="grid gap-4">
                {scopes.map((scope) => (
                  <ScopePanel
                    key={scope.id}
                    scope={scope}
                    onChange={reloadScopes}
                  />
                ))}
              </div>
            )}
          </TabsContent>
          <TabsContent
            value="auth-profiles"
            className={cn("space-y-4", animations.tabEnter)}
          >
            <section
              className={cn(
                "rounded-2xl border bg-background/70 p-5",
                animations.sectionEnter,
              )}
            >
              <SectionHeading
                title="Authentication profiles"
                description="Configure how a scan logs in. Publish a profile and prove it works before it can be selected for a scan."
              />
              <div className="mt-4">
                <AuthProfilesPanel
                  targetId={targetId}
                  scopes={scopes}
                  profiles={authProfiles}
                  loading={authLoading}
                  onChange={reloadAuthProfiles}
                />
              </div>
            </section>
          </TabsContent>
          <TabsContent
            value="checks"
            className={cn("space-y-4", animations.tabEnter)}
          >
            <div className="grid gap-4 lg:grid-cols-2">
              <ActionPanel
                icon={<RefreshCw className="size-4" />}
                title="Backend health check"
                description="Short HTTP check from NestJS to the browser-facing target URL."
                status={target.lastHealthStatus}
                detail={`Last result: ${formatDate(target.lastHealthCheckedAt)}`}
                actionLabel="Run health check"
                busy={healthBusy}
                onAction={healthCheck}
              />
              <ActionPanel
                icon={<Plug className="size-4" />}
                title="ZAP connectivity"
                description="Server-side check that asks ZAP to reach the configured target URL."
                status="MVP"
                detail={zapUrl}
                actionLabel="Check ZAP route"
                busy={zapBusy}
                onAction={connectivityCheck}
              />
            </div>
            <Alert>
              <AlertTriangle className="size-4" />
              <AlertTitle>Local lab routing</AlertTitle>
              <AlertDescription>
                Windows reaches Juice Shop through the VM IP, while ZAP may
                reach it through the Docker service name when both containers
                share a network.
              </AlertDescription>
            </Alert>
          </TabsContent>
        </Tabs>

        <CreateScopeDialog
          key={createOpen ? "open" : "closed"}
          open={createOpen}
          onOpenChange={setCreateOpen}
          targetId={targetId}
          primaryHostUrl={primaryHost?.baseUrl ?? ""}
          onCreated={() => {
            setCreateOpen(false);
            void reloadScopes();
          }}
        />
      </div>
    </TooltipProvider>
  );
}
