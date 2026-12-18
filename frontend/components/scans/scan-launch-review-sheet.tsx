"use client";

import * as React from "react";
import {
  CheckCircle2,
  Globe,
  Layers3,
  Loader2,
  Play,
  Rocket,
  ScanLine,
  ShieldCheck,
  XCircle,
} from "lucide-react";

import type {
  AuthProfile,
  AuthProfileVersion,
  Scope,
  ScanProfile,
  Target,
  TargetHealthStatus,
  ZapHealth,
} from "@/lib/api/types";
import {
  isAuthSelectionVerified,
  type AuthScanSelection,
} from "@/components/scans/auth-scan-selector";
import {
  DEFAULT_PASSIVE_SCAN_PRESET,
  formatSpiderSettingValue,
  PASSIVE_SCAN_SETTING_HELP,
  PASSIVE_SCAN_SETTING_LABELS,
  PASSIVE_SCAN_SETTING_ORDER,
  type PassiveScanMode,
  type PassiveScanSpiderConfig,
} from "@/lib/scans/passive-scan-presets";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/**
 * Read-only guarantees the backend enforces on every PASSIVE_SAFE_SCAN,
 * surfaced here so the operator confirms exactly what will (and will not) run.
 */
const SAFETY_LOCKS = [
  { label: "Active scanning", value: "Disabled" },
  { label: "AJAX spider", value: "Disabled" },
  { label: "Form submission", value: "Disabled" },
  { label: "Scope boundary", value: "Subtree-only" },
] as const;

const HEALTH_BADGE: Record<TargetHealthStatus, string> = {
  UP: "border-green-500/30 bg-green-500/10 text-green-600",
  DOWN: "border-red-500/30 bg-red-500/10 text-red-600",
  UNKNOWN: "bg-muted text-muted-foreground",
};

export interface ReadinessItem {
  label: string;
  ready: boolean;
  detail: string;
}

export interface ScanLaunchReviewSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: Target;
  scope: Scope | undefined;
  profile: ScanProfile | undefined;
  modeId: PassiveScanMode;
  modeName: string;
  spiderConfig: PassiveScanSpiderConfig;
  zapHealth: ZapHealth | null;
  readiness: ReadinessItem[];
  busy: boolean;
  authSelection: AuthScanSelection;
  authProfile: AuthProfile | null;
  authProfileVersion: AuthProfileVersion | null;
  onConfirm: () => void | Promise<void>;
}

/**
 * Pre-flight review + confirmation Sheet: the final "here is exactly what will
 * run, launch it" step of the target → scope → mode → preview → confirm → launch
 * sequence. It only visualizes state the parent already resolved and never
 * mutates launch parameters, so backend compatibility is unchanged.
 */
export function ScanLaunchReviewSheet({
  open,
  onOpenChange,
  target,
  scope,
  profile,
  modeId,
  modeName,
  spiderConfig,
  zapHealth,
  readiness,
  busy,
  authSelection,
  authProfile,
  authProfileVersion,
  onConfirm,
}: ScanLaunchReviewSheetProps) {
  const readyCount = readiness.filter((item) => item.ready).length;
  const blockers = readiness.length - readyCount;
  const ready = blockers === 0;
  const zapUrl = target.zapTargetUrl ?? target.publicBaseUrl;
  const includeRules =
    scope?.rules.filter((rule) => rule.type === "INCLUDE").length ?? 0;
  const excludeRules =
    scope?.rules.filter((rule) => rule.type === "EXCLUDE").length ?? 0;
  const recommended = modeId === DEFAULT_PASSIVE_SCAN_PRESET;
  const authVerified = isAuthSelectionVerified(authSelection);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="grid w-full grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-lg">
        <SheetHeader className="border-b bg-muted/25 p-6 pr-14 text-left">
          <div className="flex items-start gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl border bg-background text-primary ring-1 ring-border">
              <Rocket className="size-5" />
            </span>
            <div className="min-w-0 space-y-1">
              <SheetTitle className="text-lg">Review &amp; launch scan</SheetTitle>
              <SheetDescription>
                Confirm the passive safe scan below. It runs ZAP Spider discovery,
                waits for passive analysis, then imports alerts as findings.
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <ScrollArea className="min-h-0 overflow-hidden">
          <div className="space-y-4 p-6 pb-8">
            <ReadinessBanner
              ready={ready}
              readyCount={readyCount}
              total={readiness.length}
              blockers={readiness.filter((item) => !item.ready)}
            />

            <ReviewSection icon={<Globe className="size-4" />} title="Target">
              <Row label="Name" value={target.name} />
              <Row label="ZAP URL" value={zapUrl} mono />
              <div className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-xs text-muted-foreground">Health</span>
                <Badge
                  variant="outline"
                  className={cn("text-xs", HEALTH_BADGE[target.lastHealthStatus])}
                >
                  {target.lastHealthStatus}
                </Badge>
              </div>
              <div className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-xs text-muted-foreground">ZAP daemon</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-medium">
                    {zapHealth?.version ? `v${zapHealth.version}` : "Unknown"}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs",
                      zapHealth?.status === "UP"
                        ? "border-green-500/30 bg-green-500/10 text-green-600"
                        : "border-red-500/30 bg-red-500/10 text-red-600",
                    )}
                  >
                    {zapHealth?.status ?? "DOWN"}
                  </Badge>
                </div>
              </div>
            </ReviewSection>

            <ReviewSection icon={<Layers3 className="size-4" />} title="Scope">
              {scope ? (
                <>
                  <Row label="Name" value={scope.name} />
                  <div className="flex items-center justify-between gap-3 py-1.5">
                    <span className="text-xs text-muted-foreground">Rules</span>
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="text-xs">
                        {includeRules} include
                      </Badge>
                      <Badge variant="outline" className="text-xs">
                        {excludeRules} exclude
                      </Badge>
                    </div>
                  </div>
                </>
              ) : (
                <p className="py-1.5 text-sm text-muted-foreground">
                  No active scope selected.
                </p>
              )}
            </ReviewSection>

            <ReviewSection
              icon={<ScanLine className="size-4" />}
              title="Profile &amp; mode"
            >
              <Row label="Profile" value={profile?.name ?? "Not selected"} />
              <div className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-xs text-muted-foreground">Scan mode</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-sm font-medium">{modeName}</span>
                  {recommended && (
                    <Badge
                      variant="outline"
                      className="border-green-500/30 bg-green-500/10 text-[11px] text-green-600"
                    >
                      Recommended
                    </Badge>
                  )}
                </div>
              </div>
            </ReviewSection>

            <ReviewSection
              icon={<ShieldCheck className="size-4" />}
              title="Authentication"
            >
              <div className="flex items-center justify-between gap-3 py-1.5">
                <span className="text-xs text-muted-foreground">Mode</span>
                <Badge
                  variant="outline"
                  className={
                    authSelection.mode === "ANONYMOUS"
                      ? "bg-muted text-muted-foreground"
                      : authVerified
                        ? "border-green-500/30 bg-green-500/10 text-green-600"
                        : "border-amber-500/30 bg-amber-500/10 text-amber-700"
                  }
                >
                  {authSelection.mode === "ANONYMOUS"
                    ? "ANONYMOUS"
                    : authVerified
                      ? "VERIFIED PROFILE"
                      : "NOT VERIFIED"}
                </Badge>
              </div>
              {authSelection.mode === "PROFILE" ? (
                <>
                  <Row
                    label="Profile"
                    value={
                      authProfile && authProfileVersion
                        ? `${authProfile.name} r${authProfileVersion.revision}`
                        : "Not selected"
                    }
                  />
                  <Row
                    label="Method"
                    value={authProfileVersion?.authMethod ?? "Unknown"}
                  />
                  <Row
                    label="Identity"
                    value={
                      authSelection.proof?.identity.zapUserName ??
                      authSelection.proof?.identity.zapUserId ??
                      "Not reported"
                    }
                  />
                  <Row
                    label="Verification URL"
                    value={authSelection.proof?.verificationUrl ?? "Not tested"}
                    mono
                  />
                </>
              ) : (
                <p className="py-1.5 text-sm text-muted-foreground">
                  No authentication profile will be attached to this launch.
                </p>
              )}
            </ReviewSection>

            <div className="space-y-3 rounded-2xl border bg-muted/10 p-4">
              <div className="flex items-center gap-2">
                <ScanLine className="size-4 text-muted-foreground" />
                <p className="text-sm font-semibold">Discovery settings</p>
                <Badge variant="outline" className="text-[11px]">
                  Effective
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {PASSIVE_SCAN_SETTING_ORDER.map((key) => (
                  <Tooltip key={key}>
                    <TooltipTrigger asChild>
                      <div className="rounded-lg border bg-background px-3 py-2 text-left">
                        <p className="truncate text-xs text-muted-foreground">
                          {PASSIVE_SCAN_SETTING_LABELS[key]}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold tabular-nums">
                          {formatSpiderSettingValue(key, spiderConfig[key])}
                        </p>
                      </div>
                    </TooltipTrigger>
                    <TooltipContent className="max-w-xs">
                      {PASSIVE_SCAN_SETTING_HELP[key]}
                    </TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-green-500/20 bg-green-500/5 p-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-green-600" />
                <p className="text-sm font-semibold">Safety locks</p>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {SAFETY_LOCKS.map((lock) => (
                  <div
                    key={lock.label}
                    className="flex items-center justify-between gap-3 rounded-lg border bg-background px-3 py-2 text-xs"
                  >
                    <span className="text-muted-foreground">{lock.label}</span>
                    <span className="font-medium">{lock.value}</span>
                  </div>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                These read-only guarantees are enforced by backend policy and
                cannot be overridden from this screen.
              </p>
            </div>
          </div>
        </ScrollArea>

        <SheetFooter className="relative z-10 mt-0 shrink-0 flex-col-reverse items-stretch gap-2 border-t bg-background p-4 sm:flex-row sm:items-center sm:justify-end">
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Back
          </Button>
          <Button
            size="sm"
            disabled={!ready || busy || !authVerified}
            onClick={() => void onConfirm()}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Play className="size-4" />
            )}
            Launch passive scan
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function ReadinessBanner({
  ready,
  readyCount,
  total,
  blockers,
}: {
  ready: boolean;
  readyCount: number;
  total: number;
  blockers: ReadinessItem[];
}) {
  return (
    <div
      className={cn(
        "space-y-2 rounded-2xl border p-3",
        ready
          ? "border-green-500/25 bg-green-500/5"
          : "border-yellow-500/25 bg-yellow-500/5",
      )}
    >
      <div className="flex items-center gap-2">
        {ready ? (
          <CheckCircle2 className="size-4 shrink-0 text-green-600" />
        ) : (
          <XCircle className="size-4 shrink-0 text-yellow-600" />
        )}
        <p className="text-sm font-semibold">
          {ready
            ? "All pre-flight checks passed"
            : `${blockers.length} blocker${blockers.length === 1 ? "" : "s"} to resolve`}
        </p>
        <Badge variant="outline" className="ml-auto text-xs tabular-nums">
          {readyCount}/{total}
        </Badge>
      </div>
      {!ready && (
        <ul className="space-y-1 pl-6 text-xs text-muted-foreground">
          {blockers.map((item) => (
            <li key={item.label} className="flex items-center gap-1.5">
              <span className="size-1 shrink-0 rounded-full bg-yellow-600" />
              <span className="truncate">
                {item.label}
                <span className="text-muted-foreground/70"> — {item.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ReviewSection({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border bg-background/60 p-4">
      <div className="mb-1 flex items-center gap-2 text-muted-foreground">
        {icon}
        <p className="text-sm font-semibold text-foreground">{title}</p>
      </div>
      <div className="divide-y divide-border/60">{children}</div>
    </div>
  );
}

function Row({
  label,
  value,
  mono,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="shrink-0 text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "min-w-0 truncate text-right text-sm font-medium",
          mono && "font-mono text-xs",
        )}
        title={value}
      >
        {value}
      </span>
    </div>
  );
}
