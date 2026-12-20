"use client";

import * as React from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  Clock3,
  Copy,
  Fingerprint,
  Gauge,
  History,
  Layers,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Timer,
} from "lucide-react";
import type {
  ActiveScanGuardrailDetail,
  ActiveScanGuardrailVersion,
} from "@/lib/scanning/types";
import { cn } from "@/lib/utils";
import {
  ENVIRONMENT_CLASS,
  formatGuardrailDate,
  STATUS_CLASS,
  VERSION_STATUS_CLASS,
} from "./guardrail-meta";

async function copyText(value: string, message: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  } catch {
    toast.error("Could not copy to clipboard.");
  }
}

function BadgeList({
  values,
  emptyLabel = "—",
  className,
}: {
  values: string[] | undefined;
  emptyLabel?: string;
  className?: string;
}) {
  if (!values || values.length === 0) {
    return <span className="text-xs text-muted-foreground">{emptyLabel}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {values.map((value) => (
        <Badge
          key={value}
          variant="outline"
          className={cn(
            "max-w-full font-mono text-[11px] whitespace-normal break-all",
            className,
          )}
        >
          {value}
        </Badge>
      ))}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="min-w-0 text-sm">{children}</div>
    </div>
  );
}

/** default → max limit pair, rendered as a compact bounded metric. */
function LimitRow({
  label,
  def,
  max,
  unit,
}: {
  label: string;
  def: number | string;
  max?: number | string;
  unit?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 px-3 py-2">
      <span className="min-w-0 shrink-0 text-xs text-muted-foreground">
        {label}
      </span>
      <span className="min-w-0 truncate text-right text-sm font-medium tabular-nums">
        {def}
        {unit ? ` ${unit}` : ""}
        {max != null && (
          <span className="text-muted-foreground">
            {" "}
            / {max}
            {unit ? ` ${unit}` : ""} max
          </span>
        )}
      </span>
    </div>
  );
}

/** Consistent titled block so every section reads at the same hierarchy. */
function SectionCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          {icon}
          {title}
        </CardTitle>
        {description && (
          <CardDescription className="text-xs">{description}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-3">{children}</CardContent>
    </Card>
  );
}

function VersionBody({ version }: { version: ActiveScanGuardrailVersion }) {
  return (
    <div className="space-y-4">
      {/* Summary band — the three facts that decide whether a launch is even
          permitted, surfaced above the detailed limits. */}
      <div className="grid grid-cols-3 gap-2">
        <div className="min-w-0 rounded-2xl border bg-muted/25 p-3 text-center">
          <p className="truncate text-xs text-muted-foreground">Attack ceiling</p>
          <p className="mt-1 truncate text-sm font-semibold">
            {version.maxAttackStrength}
          </p>
        </div>
        <div className="min-w-0 rounded-2xl border bg-muted/25 p-3 text-center">
          <p className="truncate text-xs text-muted-foreground">Candidate cap</p>
          <p className="mt-1 truncate text-sm font-semibold tabular-nums">
            {version.candidateCap}
          </p>
        </div>
        <div className="min-w-0 rounded-2xl border bg-muted/25 p-3 text-center">
          <p className="truncate text-xs text-muted-foreground">Approval</p>
          <p className="mt-1 truncate text-sm font-semibold">
            {version.requiresApproval ? "Required" : "Auto"}
          </p>
        </div>
      </div>

      <SectionCard
        icon={<ShieldAlert className="size-4 text-primary" aria-hidden="true" />}
        title="Compatibility & approval"
        description="Where this guardrail may run and whether a human must sign off."
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Requires approval">
            <Badge
              variant="outline"
              className={cn(
                "text-xs",
                version.requiresApproval
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                  : "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400",
              )}
            >
              {version.requiresApproval ? "Approval required" : "Auto-approved"}
            </Badge>
          </Field>
          <Field label="Authentication mode">
            <Badge variant="outline" className="font-mono text-[11px]">
              {version.authenticationMode}
            </Badge>
          </Field>
          <Field label="Permitted environments">
            <div className="flex flex-wrap gap-1.5">
              {version.permittedEnvironments.length === 0 ? (
                <span className="text-xs text-muted-foreground">—</span>
              ) : (
                version.permittedEnvironments.map((env) => (
                  <Badge
                    key={env}
                    variant="outline"
                    className={cn("text-[11px]", ENVIRONMENT_CLASS[env])}
                  >
                    {env}
                  </Badge>
                ))
              )}
            </div>
          </Field>
          <Field label="Compatible policy families">
            <BadgeList values={version.compatiblePolicyFamilies} />
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        icon={<Gauge className="size-4 text-primary" aria-hidden="true" />}
        title="Attack intensity"
        description="Default and maximum aggressiveness the backend will allow."
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <LimitRow
            label="Attack strength"
            def={version.defaultAttackStrength}
            max={version.maxAttackStrength}
          />
          <LimitRow label="Alert threshold" def={version.defaultAlertThreshold} />
          <LimitRow label="Candidate cap" def={version.candidateCap} />
          <LimitRow label="Max alerts / rule" def={version.maxAlertsPerRule} />
          <LimitRow label="Max results to list" def={version.maxResultsToList} />
          <LimitRow label="Max hosts" def={version.maxHosts} />
        </div>
      </SectionCard>

      <SectionCard
        icon={<Timer className="size-4 text-primary" aria-hidden="true" />}
        title="Duration & rate limits"
        description="Timing and throughput ceilings applied to the run."
      >
        <div className="grid gap-2 sm:grid-cols-2">
          <LimitRow
            label="Scan duration"
            def={version.defaultScanDurationMinutes}
            max={version.maxScanDurationMinutes}
            unit="min"
          />
          <LimitRow
            label="Rule duration"
            def={version.defaultRuleDurationMinutes}
            max={version.maxRuleDurationMinutes}
            unit="min"
          />
          <LimitRow
            label="Threads / host"
            def={version.defaultThreadsPerHost}
            max={version.maxThreadsPerHost}
          />
          <LimitRow
            label="Requests / second"
            def={version.defaultRequestsPerSecond}
            max={version.maxRequestsPerSecond}
          />
        </div>
      </SectionCard>

      <SectionCard
        icon={<Layers className="size-4 text-primary" aria-hidden="true" />}
        title="Permitted surface"
        description="Which methods, content types and input vectors may be attacked."
      >
        <Field label="HTTP methods">
          <div className="space-y-1.5">
            <BadgeList values={version.allowedHttpMethods} />
            <p className="text-[11px] text-muted-foreground">
              Default: {version.defaultHttpMethods.join(", ") || "—"}
            </p>
          </div>
        </Field>
        <Field label="Content types">
          <div className="space-y-1.5">
            <BadgeList values={version.allowedContentTypes} />
            <p className="text-[11px] text-muted-foreground">
              Default: {version.defaultContentTypes.join(", ") || "—"}
            </p>
          </div>
        </Field>
        <Field label="Input vectors">
          <div className="space-y-1.5">
            <BadgeList values={version.allowedInputVectors} />
            <p className="text-[11px] text-muted-foreground">
              Default: {version.defaultInputVectors.join(", ") || "—"}
            </p>
          </div>
        </Field>
        <Separator />
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Body injection">
            <Badge variant="outline" className="text-xs">
              {version.bodyInjectionEnabled ? "Enabled" : "Disabled"}
            </Badge>
          </Field>
          <Field label="Max body size">
            <span className="text-sm tabular-nums">
              {version.maxBodyBytes.toLocaleString()} bytes
            </span>
          </Field>
          <Field label="CSRF strategy">
            <Badge variant="outline" className="font-mono text-[11px]">
              {version.csrfStrategy}
            </Badge>
          </Field>
        </div>
      </SectionCard>

      <SectionCard
        icon={<Fingerprint className="size-4 text-primary" aria-hidden="true" />}
        title="Integrity & lifecycle"
        description="Config fingerprint and revision timestamps."
      >
        <div className="flex items-center justify-between gap-3 rounded-xl border bg-muted/20 px-3 py-2">
          <span className="min-w-0 truncate font-mono text-xs">
            {version.configFingerprint}
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Copy config fingerprint"
                onClick={() =>
                  void copyText(
                    version.configFingerprint,
                    "Config fingerprint copied.",
                  )
                }
              >
                <Copy className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Copy fingerprint</TooltipContent>
          </Tooltip>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Published">
            {formatGuardrailDate(version.publishedAt)}
          </Field>
          <Field label="Created">{formatGuardrailDate(version.createdAt)}</Field>
          <Field label="Updated">{formatGuardrailDate(version.updatedAt)}</Field>
        </div>
      </SectionCard>
    </div>
  );
}

/**
 * Read-only detail sheet for one guardrail. The active tab shows the latest
 * version's enforced limits; the History tab lists every revision returned by
 * the detail endpoint. Guardrails are backend-owned and immutable, so there
 * are no mutation controls here.
 */
export function GuardrailDetailSheet({
  open,
  detail,
  loading,
  onOpenChange,
  onRefresh,
}: {
  open: boolean;
  detail: ActiveScanGuardrailDetail | null;
  loading: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => void;
}) {
  const versions = (detail?.versions ?? []).filter(
    (version): version is ActiveScanGuardrailVersion => version !== null,
  );
  const latest = detail?.latestVersion ?? versions[0] ?? null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-dvh data-[side=right]:w-full flex-col overflow-hidden p-0 data-[side=right]:sm:max-w-2xl data-[side=right]:lg:max-w-3xl">
        <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
          {loading || !detail ? (
            <div className="flex items-start gap-4">
              <Skeleton className="size-14 rounded-2xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-6 w-56" />
                <Skeleton className="h-4 w-72 max-w-full" />
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-4">
              <span
                className={cn(
                  "flex size-14 shrink-0 items-center justify-center rounded-2xl border ring-1 ring-border",
                  detail.status === "ACTIVE"
                    ? "bg-primary/10 text-primary"
                    : "bg-muted text-muted-foreground",
                )}
              >
                <ShieldAlert className="size-6" aria-hidden="true" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <SheetTitle className="truncate text-xl">
                    {detail.name}
                  </SheetTitle>
                  <Badge
                    variant="outline"
                    className={cn("text-xs capitalize", STATUS_CLASS[detail.status])}
                  >
                    {detail.status.toLowerCase()}
                  </Badge>
                </div>
                <SheetDescription className="mt-1">
                  {detail.description ?? "No description provided."}
                </SheetDescription>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {detail.code}
                  </Badge>
                  {latest && (
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[11px]",
                        VERSION_STATUS_CLASS[latest.status],
                      )}
                    >
                      rev {latest.revision} · {latest.status.toLowerCase()}
                    </Badge>
                  )}
                  {latest?.requiresApproval && (
                    <Badge
                      variant="outline"
                      className="border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-400"
                    >
                      Approval required
                    </Badge>
                  )}
                </div>
              </div>
            </div>
          )}
        </SheetHeader>

        <ScrollArea className="min-h-0 w-full flex-1 [&_[data-slot=scroll-area-viewport]>div]:!block [&_[data-slot=scroll-area-viewport]>div]:!min-w-full">
          <div className="w-full min-w-0 max-w-full overflow-x-hidden p-6">
            {loading || !detail ? (
              <div className="space-y-4">
                <Skeleton className="h-9 w-full" />
                <Skeleton className="h-40 w-full rounded-2xl" />
                <Skeleton className="h-40 w-full rounded-2xl" />
              </div>
            ) : !latest ? (
              <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                This guardrail has no versions yet.
              </p>
            ) : (
              <Tabs defaultValue="current" className="w-full min-w-0">
                <TabsList className="grid h-auto w-full grid-cols-2 p-1">
                  <TabsTrigger value="current" className="py-1.5">
                    <ShieldCheck className="size-4" />
                    <span>Effective limits</span>
                  </TabsTrigger>
                  <TabsTrigger value="history" className="py-1.5">
                    <History className="size-4" />
                    <span>History</span>
                    {versions.length > 0 && (
                      <Badge
                        variant="secondary"
                        className="ml-1 h-4 min-w-4 px-1 text-[10px]"
                      >
                        {versions.length}
                      </Badge>
                    )}
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="current" className="mt-4">
                  <VersionBody version={latest} />
                </TabsContent>

                <TabsContent value="history" className="mt-4 space-y-3">
                  {versions.length === 0 ? (
                    <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
                      No revision history available.
                    </p>
                  ) : (
                    versions.map((version) => (
                      <Card key={version.id}>
                        <CardHeader className="pb-2">
                          <div className="flex items-center justify-between gap-3">
                            <CardTitle className="flex items-center gap-2 text-sm">
                              <Badge
                                variant="outline"
                                className={cn(
                                  "text-[11px]",
                                  VERSION_STATUS_CLASS[version.status],
                                )}
                              >
                                rev {version.revision} · {version.status.toLowerCase()}
                              </Badge>
                            </CardTitle>
                            <CardDescription className="flex items-center gap-1.5 text-xs">
                              <Clock3 className="size-3" aria-hidden="true" />
                              {formatGuardrailDate(
                                version.publishedAt ?? version.createdAt,
                              )}
                            </CardDescription>
                          </div>
                        </CardHeader>
                        <CardContent className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                          <span>
                            Attack: {version.defaultAttackStrength} /{" "}
                            {version.maxAttackStrength} max
                          </span>
                          <span>Candidate cap: {version.candidateCap}</span>
                          <span>
                            Scan ≤ {version.maxScanDurationMinutes} min ·{" "}
                            {version.maxRequestsPerSecond} req/s
                          </span>
                          <span className="truncate font-mono">
                            {version.configFingerprint.slice(0, 16)}…
                          </span>
                        </CardContent>
                      </Card>
                    ))
                  )}
                </TabsContent>
              </Tabs>
            )}
          </div>
        </ScrollArea>

        <SheetFooter className="border-t bg-background p-4">
          <Button
            variant="outline"
            className="w-full sm:w-auto"
            disabled={loading}
            onClick={onRefresh}
          >
            <RefreshCw className={cn("size-4", loading && "animate-spin")} />
            Refresh
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
