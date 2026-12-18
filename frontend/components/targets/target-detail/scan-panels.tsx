"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSearch,
  Info,
  Loader2,
  Lock,
  Play,
  Rocket,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  XCircle,
} from "lucide-react";

import type {
  AuthProfile,
  ScanConfigOverrides,
  ScanExecution,
  ScanExecutionStatus,
  ScanProfile,
  Scope,
  Target,
  ZapHealth,
} from "@/lib/api/types";
import {
  AuthScanSelector,
  isAuthSelectionVerified,
  selectedAuthOption,
  type AuthScanSelection,
} from "@/components/scans/auth-scan-selector";
import {
  buildSpiderOverrides,
  CUSTOM_PASSIVE_SCAN_MODE,
  DEFAULT_PASSIVE_SCAN_PRESET,
  formatSpiderSettingValue,
  PASSIVE_SCAN_PRESETS,
  PASSIVE_SCAN_SETTING_HELP,
  PASSIVE_SCAN_SETTING_LABELS,
  PASSIVE_SCAN_SETTING_ORDER,
  type PassiveScanMode,
} from "@/lib/scans/passive-scan-presets";
import {
  formatScanStatusLabel,
  SCAN_STATUS_BADGE_CLASS,
} from "@/lib/scans/status";
import { cn } from "@/lib/utils";
import { animations } from "@/lib/ui/animations";
import { ScanConfigDialog } from "@/components/scans/scan-config-dialog";
import { ScanLaunchReviewSheet } from "@/components/scans/scan-launch-review-sheet";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  RISK_CHIP_CLASS,
  RISK_CHIP_ORDER,
  type ScanReadinessItem,
  formatDate,
  isPresetMode,
  isScanActive,
  riskCount,
  spiderConfigFromOverrides,
} from "./utils";

export function ScanLaunchPanel({
  readiness,
  activeScopes,
  profiles,
  authProfiles,
  authLoading,
  authSelection,
  onAuthSelectionChange,
  selectedScopeId,
  selectedProfileId,
  onScopeChange,
  onProfileChange,
  ready,
  busy,
  onStart,
  zapHealth,
  target,
}: {
  readiness: ScanReadinessItem[];
  activeScopes: Scope[];
  profiles: ScanProfile[];
  authProfiles: AuthProfile[];
  authLoading: boolean;
  authSelection: AuthScanSelection;
  onAuthSelectionChange: (selection: AuthScanSelection) => void;
  selectedScopeId: string;
  selectedProfileId: string;
  onScopeChange: (value: string) => void;
  onProfileChange: (value: string) => void;
  ready: boolean;
  busy: boolean;
  onStart: (overrides?: ScanConfigOverrides) => void | Promise<void>;
  zapHealth?: ZapHealth | null;
  target?: Target | null;
}) {
  const [configOpen, setConfigOpen] = React.useState(false);
  const [reviewOpen, setReviewOpen] = React.useState(false);
  const [scanMode, setScanMode] = React.useState<PassiveScanMode>(
    DEFAULT_PASSIVE_SCAN_PRESET,
  );
  const [customOverrides, setCustomOverrides] =
    React.useState<ScanConfigOverrides | null>(null);
  const [browserDiscovery, setBrowserDiscovery] = React.useState(false);
  const [clientSpider, setClientSpider] = React.useState(false);
  const applyCustomOverrides = React.useCallback(
    (overrides: ScanConfigOverrides | null) => {
      setCustomOverrides(overrides);
      if (typeof overrides?.ajaxSpiderConfig?.enabled === "boolean")
        setBrowserDiscovery(overrides.ajaxSpiderConfig.enabled);
      if (typeof overrides?.clientSpiderConfig?.enabled === "boolean")
        setClientSpider(overrides.clientSpiderConfig.enabled);
    },
    [],
  );
  const readyCount = readiness.filter((item) => item.ready).length;
  const blockers = readiness.length - readyCount;
  const readinessProgress = Math.round((readyCount / readiness.length) * 100);
  const selectedScope = activeScopes.find(
    (scope) => scope.id === selectedScopeId,
  );
  const selectedProfile = profiles.find(
    (profile) => profile.id === selectedProfileId,
  );
  const selectedPreset = isPresetMode(scanMode)
    ? PASSIVE_SCAN_PRESETS[scanMode]
    : null;
  const selectedSpiderConfig =
    selectedPreset?.spiderConfig ?? spiderConfigFromOverrides(customOverrides);
  const selectedModeName =
    selectedPreset?.name ?? CUSTOM_PASSIVE_SCAN_MODE.name;
  const authVerified =
    authSelection.mode === "ANONYMOUS" ||
    isAuthSelectionVerified(authSelection);
  const selectedAuth = selectedAuthOption(authProfiles, authSelection);

  async function handleStart() {
    if (isPresetMode(scanMode)) {
      await onStart({
        ...buildSpiderOverrides(PASSIVE_SCAN_PRESETS[scanMode].spiderConfig),
        ...(browserDiscovery ? { ajaxSpiderConfig: { enabled: true } } : {}),
        ...(clientSpider ? { clientSpiderConfig: { enabled: true } } : {}),
      });
      return;
    }
    const base =
      customOverrides ??
      buildSpiderOverrides(PASSIVE_SCAN_PRESETS.balanced.spiderConfig);
    await onStart({
      ...base,
      ajaxSpiderConfig: {
        ...(base.ajaxSpiderConfig ?? {}),
        enabled: browserDiscovery,
      },
      clientSpiderConfig: {
        ...(base.clientSpiderConfig ?? {}),
        enabled: clientSpider,
      },
    });
  }

  return (
    <Card
      className={cn(
        "overflow-hidden border-muted bg-card/80",
        animations.cardEnter,
      )}
    >
      <CardHeader className="border-b bg-muted/20">
        <div className="flex items-start justify-between gap-4">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Play className="size-4" />
              Passive safe scan
            </CardTitle>
            <CardDescription>
              Launches ZAP Spider, waits for passive analysis, and imports
              alerts as reviewable findings.
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className={
              ready
                ? "border-green-500/30 bg-green-500/10 text-green-600"
                : "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500"
            }
          >
            {ready ? "Ready" : "Blocked"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-5 pt-5">
        <div className="rounded-2xl border bg-muted/10 p-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold">
                  {readyCount}/{readiness.length} checks ready
                </p>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-xs",
                    blockers === 0
                      ? "border-green-500/30 bg-green-500/10 text-green-600"
                      : "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
                  )}
                >
                  {blockers === 0
                    ? "No blockers"
                    : `${blockers} blocker${blockers === 1 ? "" : "s"}`}
                </Badge>
              </div>
              <p className="truncate text-xs text-muted-foreground">
                Scope: {selectedScope?.name ?? "not selected"} · Profile:{" "}
                {selectedProfile?.name ?? "not selected"}
              </p>
            </div>
            <div className="w-full shrink-0 sm:w-44">
              <Progress
                value={readinessProgress}
                className={cn(
                  "h-2",
                  animations.progressTransition,
                  blockers === 0 &&
                    "[&_[data-slot=progress-indicator]]:bg-green-500",
                )}
              />
            </div>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {readiness.map((item) => (
            <ReadinessCard
              key={item.label}
              item={item}
              zapHealth={zapHealth}
              target={target}
            />
          ))}
        </div>
        <div className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="min-w-0 space-y-1.5">
            <Label>Active scope</Label>
            <Select value={selectedScopeId} onValueChange={onScopeChange}>
              <SelectTrigger className="h-10 w-full min-w-0">
                <SelectValue placeholder="Select an active scope" />
              </SelectTrigger>
              <SelectContent
                position="popper"
                className="min-w-[var(--radix-select-trigger-width)]"
              >
                {activeScopes.map((scope) => (
                  <SelectItem key={scope.id} value={scope.id}>
                    {scope.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <Label>Scan profile</Label>
            <Select value={selectedProfileId} onValueChange={onProfileChange}>
              <SelectTrigger className="h-10 w-full min-w-0">
                <SelectValue placeholder="Select PASSIVE_SAFE_SCAN" />
              </SelectTrigger>
              <SelectContent
                position="popper"
                className="min-w-[var(--radix-select-trigger-width)]"
              >
                {profiles.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id}>
                    {profile.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="space-y-4 rounded-2xl border bg-muted/10 p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold">Scan configuration</p>
                <Badge variant="outline" className="text-xs">
                  {selectedModeName}
                </Badge>
                {scanMode === DEFAULT_PASSIVE_SCAN_PRESET && (
                  <Badge
                    variant="outline"
                    className="border-green-500/30 bg-green-500/10 text-xs text-green-600"
                  >
                    Recommended
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Presets tune ZAP Spider discovery; passive analysis runs on the
                traffic it finds.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full shrink-0 gap-2 sm:w-auto"
              onClick={() => setConfigOpen(true)}
            >
              <SlidersHorizontal className="size-3.5" />
              Configure
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
            {PASSIVE_SCAN_SETTING_ORDER.map((key) => (
              <Tooltip key={key}>
                <TooltipTrigger asChild>
                  <div className="rounded-lg border bg-background px-3 py-2">
                    <p className="truncate text-[11px] text-muted-foreground">
                      {PASSIVE_SCAN_SETTING_LABELS[key]}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold tabular-nums">
                      {formatSpiderSettingValue(key, selectedSpiderConfig[key])}
                    </p>
                  </div>
                </TooltipTrigger>
                <TooltipContent className="max-w-xs">
                  {PASSIVE_SCAN_SETTING_HELP[key]}
                </TooltipContent>
              </Tooltip>
            ))}
          </div>
          <div className="rounded-lg border bg-background p-3">
            <p className="text-sm font-medium">Discovery engines</p>
            <p className="text-[11px] text-muted-foreground">
              Layers that generate traffic for passive analysis. Regular Spider
              always runs; add browser-driven discovery for JavaScript-heavy
              apps.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                className="gap-1 rounded-lg py-1 text-[11px]"
              >
                <Lock className="size-3 text-muted-foreground" />
                Regular Spider
              </Badge>
              <EngineToggle
                id="browser-discovery"
                label="Browser Discovery (Ajax)"
                ariaLabel="Enable Browser Discovery"
                checked={browserDiscovery}
                onCheckedChange={setBrowserDiscovery}
              />
              <EngineToggle
                id="client-spider"
                label="Client Spider"
                ariaLabel="Enable Client Spider"
                checked={clientSpider}
                onCheckedChange={setClientSpider}
              />
            </div>
            {(browserDiscovery || clientSpider) && (
              <p className="mt-2 text-[11px] text-amber-600 dark:text-amber-500">
                Browser-driven discovery is slower and needs a browser in the
                ZAP environment; it fails cleanly if unavailable. Tune each
                engine in Configure → Discovery.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" className="gap-1 rounded-lg text-[11px]">
              <ShieldCheck className="size-3 text-green-600" />
              Passive-only
            </Badge>
            <Badge variant="outline" className="rounded-lg text-[11px]">
              Active scan disabled
            </Badge>
            <Badge variant="outline" className="rounded-lg text-[11px]">
              Scope-only enforced
            </Badge>
          </div>
        </div>
        <AuthScanSelector
          title="Authentication"
          targetId={target?.id ?? ""}
          scopeId={selectedScopeId}
          profiles={authProfiles}
          selection={authSelection}
          onChange={onAuthSelectionChange}
          loading={authLoading}
          disabled={busy}
        />
        <ScanConfigDialog
          open={configOpen}
          onOpenChange={setConfigOpen}
          profileId={selectedProfileId}
          scanMode={scanMode}
          onScanModeChange={setScanMode}
          onCustomOverridesChange={applyCustomOverrides}
          presetSpiderConfig={
            selectedPreset?.spiderConfig ??
            PASSIVE_SCAN_PRESETS.balanced.spiderConfig
          }
        />
        <div className="flex flex-wrap items-center gap-2">
          <Button
            disabled={!ready || busy || !authVerified}
            className={animations.buttonPress}
            onClick={() => setReviewOpen(true)}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Rocket className="size-4" />
            )}
            Review &amp; launch
          </Button>
          <Badge variant="outline" className="text-xs">
            {selectedModeName}
          </Badge>
          {!ready && (
            <span className="text-xs text-muted-foreground">
              Resolve the blockers above to launch.
            </span>
          )}
          {ready && !authVerified && (
            <span className="text-xs text-muted-foreground">
              Run Test Authentication before launch.
            </span>
          )}
        </div>
        {target && (
          <ScanLaunchReviewSheet
            open={reviewOpen}
            onOpenChange={setReviewOpen}
            target={target}
            scope={selectedScope}
            profile={selectedProfile}
            modeId={scanMode}
            modeName={selectedModeName}
            spiderConfig={selectedSpiderConfig}
            zapHealth={zapHealth ?? null}
            readiness={readiness}
            busy={busy}
            authSelection={authSelection}
            authProfile={selectedAuth?.profile ?? null}
            authProfileVersion={selectedAuth?.version ?? null}
            onConfirm={handleStart}
          />
        )}
      </CardContent>
    </Card>
  );
}

function EngineToggle({
  id,
  label,
  ariaLabel,
  checked,
  onCheckedChange,
}: {
  id: string;
  label: string;
  ariaLabel: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className="flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 transition-colors hover:border-primary/40 hover:bg-muted/30"
    >
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        aria-label={ariaLabel}
        className="cursor-pointer"
      />
      <span className="text-xs font-medium">{label}</span>
    </label>
  );
}

function ReadinessCard({
  item,
  zapHealth,
  target,
}: {
  item: ScanReadinessItem;
  zapHealth?: ZapHealth | null;
  target?: Target | null;
}) {
  const isZap = item.label === "ZAP is reachable";
  const isHealth = item.label === "Target health is up";
  const cardContent = (
    <div
      className={cn(
        "flex items-start gap-2 rounded-xl border bg-muted/20 px-3 py-2 text-left w-full h-full",
        animations.colorTransition,
        (isZap || isHealth) &&
          "cursor-pointer hover:bg-muted/40 hover:border-muted-foreground/30",
      )}
    >
      {item.ready ? (
        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-green-600" />
      ) : (
        <XCircle className="mt-0.5 size-4 shrink-0 text-yellow-600" />
      )}
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium flex items-center gap-1">
          <span>{item.label}</span>
          {(isZap || isHealth) && (
            <Info className="size-3 text-muted-foreground opacity-50" />
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground">{item.detail}</p>
      </div>
    </div>
  );
  if (isZap)
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "w-full text-left p-0 border-0 bg-transparent focus:outline-none",
              animations.buttonPress,
            )}
          >
            {cardContent}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-4">
          <ZapDiagnostics ready={item.ready} zapHealth={zapHealth} />
        </PopoverContent>
      </Popover>
    );
  if (isHealth)
    return (
      <Popover>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "w-full text-left p-0 border-0 bg-transparent focus:outline-none",
              animations.buttonPress,
            )}
          >
            {cardContent}
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-80 p-4">
          <HealthDiagnostics ready={item.ready} target={target} />
        </PopoverContent>
      </Popover>
    );
  return <div>{cardContent}</div>;
}

function ZapDiagnostics({
  ready,
  zapHealth,
}: {
  ready: boolean;
  zapHealth?: ZapHealth | null;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <h4 className="font-semibold leading-none text-foreground">
          ZAP Daemon Diagnostics
        </h4>
        <p className="text-xs text-muted-foreground">
          Status checks between NestJS and OWASP ZAP VM.
        </p>
      </div>
      <Separator />
      <div className="grid grid-cols-3 gap-y-2 text-xs">
        <span className="text-muted-foreground col-span-1">Status:</span>
        <span
          className={cn(
            "font-semibold col-span-2 capitalize",
            ready ? "text-green-600" : "text-yellow-600",
          )}
        >
          {zapHealth?.status ?? "DOWN"}
        </span>
        <span className="text-muted-foreground col-span-1">Daemon URL:</span>
        <span
          className="font-mono truncate col-span-2"
          title={zapHealth?.zapBaseUrl}
        >
          {zapHealth?.zapBaseUrl ?? "Not Configured"}
        </span>
        <span className="text-muted-foreground col-span-1">Version:</span>
        <span className="col-span-2 font-semibold">
          {zapHealth?.version ? `v${zapHealth.version}` : "Unknown"}
        </span>
        <span className="text-muted-foreground col-span-1">API Mode:</span>
        <span className="col-span-2 capitalize">
          {zapHealth?.mode ?? "Unknown"}
        </span>
        <span className="text-muted-foreground col-span-1">Latency:</span>
        <span className="col-span-2">
          {zapHealth?.latencyMs ? `${zapHealth.latencyMs}ms` : "N/A"}
        </span>
        <span className="text-muted-foreground col-span-1">Error:</span>
        <span className="col-span-2 truncate" title={zapHealth?.errorMessage}>
          {zapHealth?.errorMessage ?? "None"}
        </span>
        <span className="text-muted-foreground col-span-1">Checked At:</span>
        <span className="col-span-2">
          {formatDate(zapHealth?.checkedAt ?? null)}
        </span>
      </div>
      {!ready && (
        <div className="rounded-lg bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-500 flex items-start gap-2 border border-amber-500/20">
          <AlertTriangle className="size-4 mt-0.5 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <p className="font-medium">Troubleshooting ZAP Connection:</p>
            <ul className="list-disc pl-4 space-y-0.5 opacity-90">
              <li>
                Verify the ZAP Docker container in VMware Ubuntu is running.
              </li>
              <li>Check if the backend ZAP URL matches your VM IP address.</li>
              <li>Confirm the ZAP JSON API is enabled and permits the host IP.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function HealthDiagnostics({
  ready,
  target,
}: {
  ready: boolean;
  target?: Target | null;
}) {
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <h4 className="font-semibold leading-none text-foreground">
          Target Health Diagnostics
        </h4>
        <p className="text-xs text-muted-foreground">
          Direct HTTP health checks to target public base URL.
        </p>
      </div>
      <Separator />
      <div className="grid grid-cols-3 gap-y-2 text-xs">
        <span className="text-muted-foreground col-span-1">Status:</span>
        <span
          className={cn(
            "font-semibold col-span-2 capitalize",
            ready ? "text-green-600" : "text-red-600",
          )}
        >
          {target?.lastHealthStatus ?? "UNKNOWN"}
        </span>
        <span className="text-muted-foreground col-span-1">Checked URL:</span>
        <span
          className="font-mono truncate col-span-2"
          title={target?.publicBaseUrl}
        >
          {target?.publicBaseUrl}
        </span>
        <span className="text-muted-foreground col-span-1">Last Checked:</span>
        <span className="col-span-2">
          {formatDate(target?.lastHealthCheckedAt ?? null)}
        </span>
      </div>
      {!ready && (
        <div className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-700 dark:text-rose-400 flex items-start gap-2 border border-rose-500/20">
          <ShieldAlert className="size-4 mt-0.5 shrink-0" />
          <div className="space-y-1">
            <p className="font-medium">Troubleshooting Target Host:</p>
            <ul className="list-disc pl-4 space-y-0.5 opacity-90">
              <li>Verify Juice Shop container in your VM Ubuntu is running.</li>
              <li>Check that the host URL is correct and port 3000 is open.</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export function LatestScansPanel({
  scans,
  onOpen,
  onOpenAll,
}: {
  scans: ScanExecution[];
  onOpen: (id: string) => void;
  onOpenAll: () => void;
}) {
  const liveCount = scans.filter((scan) => isScanActive(scan.status)).length;
  return (
    <Card className={animations.cardEnter}>
      <CardHeader className="border-b bg-muted/20">
        <CardTitle className="flex items-center gap-2 text-base">
          <FileSearch className="size-4" />
          Latest scans
        </CardTitle>
        <CardDescription>
          Recent passive scan executions for this target.
        </CardDescription>
        {(liveCount > 0 || scans.length > 0) && (
          <CardAction className="flex items-center gap-2">
            {liveCount > 0 && (
              <Badge
                variant="outline"
                className="gap-1.5 border-blue-500/30 bg-blue-500/10 text-xs text-blue-600"
              >
                <LivePulse />
                {liveCount} live
              </Badge>
            )}
            {scans.length > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground"
                onClick={onOpenAll}
              >
                View all
                <ArrowRight className="size-3.5" />
              </Button>
            )}
          </CardAction>
        )}
      </CardHeader>
      <CardContent className="pt-5">
        {scans.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            No scan executions yet.
          </div>
        ) : (
          <div className="space-y-2">
            {scans.map((scan) => (
              <LatestScanRow key={scan.id} scan={scan} onOpen={onOpen} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function LatestScanRow({
  scan,
  onOpen,
}: {
  scan: ScanExecution;
  onOpen: (id: string) => void;
}) {
  const active = isScanActive(scan.status);
  const chips = RISK_CHIP_ORDER.map((risk) => ({
    risk,
    count: riskCount(scan, risk),
  })).filter((chip) => chip.count > 0);
  return (
    <button
      type="button"
      className={cn(
        "flex w-full items-center justify-between gap-3 rounded-xl border bg-muted/20 px-3 py-2 text-left",
        animations.colorTransition,
        animations.buttonPress,
        "hover:bg-muted/40",
      )}
      onClick={() => onOpen(scan.id)}
    >
      <div className="min-w-0 flex-1 space-y-1.5">
        <p className="truncate text-sm font-medium">{scan.scanProfile.name}</p>
        <p className="text-xs text-muted-foreground">
          {formatDate(scan.queuedAt)} · {scan.findingsCount} finding
          {scan.findingsCount === 1 ? "" : "s"}
        </p>
        {active ? (
          <div className="flex items-center gap-1.5 text-xs font-medium text-blue-600">
            <LivePulse />
            <span className="truncate">
              {scan.currentPhase ?? formatScanStatusLabel(scan.status)}
            </span>
          </div>
        ) : (
          chips.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {chips.map((chip) => (
                <Badge
                  key={chip.risk}
                  variant="outline"
                  className={cn(
                    "text-[10px] font-medium",
                    RISK_CHIP_CLASS[chip.risk],
                  )}
                >
                  {chip.risk[0]} {chip.count}
                </Badge>
              ))}
            </div>
          )
        )}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-2">
        <ScanStatusPill status={scan.status} />
        {active && (
          <Progress
            value={scan.progress}
            className={cn(
              "hidden h-1.5 w-20 sm:block",
              animations.progressTransition,
            )}
          />
        )}
      </div>
    </button>
  );
}

function LivePulse() {
  return (
    <span className="relative flex size-1.5" aria-hidden>
      <span className="absolute inline-flex size-full animate-ping rounded-full bg-blue-500/70" />
      <span className="relative inline-flex size-1.5 rounded-full bg-blue-500" />
    </span>
  );
}
function ScanStatusPill({ status }: { status: ScanExecutionStatus }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "whitespace-nowrap text-xs",
        SCAN_STATUS_BADGE_CLASS[status],
      )}
    >
      {formatScanStatusLabel(status)}
    </Badge>
  );
}
