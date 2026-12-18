"use client";

import * as React from "react";
import {
  ArrowUpRight,
  Bug,
  CalendarDays,
  Check,
  ExternalLink,
  FileText,
  Fingerprint,
  Link2,
  Loader2,
  RotateCcw,
  Wrench,
  X,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

import type {
  FindingRisk,
  ZapFinding,
  ZapFindingStatus,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { FindingScanBadges } from "./finding-scan-badges";
import { AiPriorityBadge } from "./finding-ai-badges";
import { FindingAiPanel } from "./finding-ai-panel";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type FindingAction = "validate" | "false-positive" | "reopen";

export const RISK_CLASS: Record<FindingRisk, string> = {
  CRITICAL: "border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400",
  HIGH: "border-orange-500/30 bg-orange-500/10 text-orange-600 dark:text-orange-400",
  MEDIUM:
    "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
  LOW: "border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-blue-400",
  INFO: "bg-muted text-muted-foreground",
};

const STATUS_CLASS: Record<ZapFindingStatus, string> = {
  NEEDS_REVIEW:
    "border-yellow-500/30 bg-yellow-500/10 text-yellow-700 dark:text-yellow-500",
  VALIDATED:
    "border-green-500/30 bg-green-500/10 text-green-600 dark:text-green-400",
  FALSE_POSITIVE: "bg-muted text-muted-foreground",
};

function statusLabel(status: ZapFindingStatus) {
  return status.replaceAll("_", " ").toLowerCase();
}

export function FindingRiskBadge({ risk }: { risk: FindingRisk }) {
  return (
    <Badge variant="outline" className={cn("text-xs", RISK_CLASS[risk])}>
      {risk}
    </Badge>
  );
}

export function FindingStatusBadge({ status }: { status: ZapFindingStatus }) {
  return (
    <Badge variant="outline" className={cn("text-xs", STATUS_CLASS[status])}>
      {statusLabel(status)}
    </Badge>
  );
}

interface ActionConfig {
  action: FindingAction;
  label: string;
  icon: React.ReactNode;
  className: string;
  show: (status: ZapFindingStatus) => boolean;
}

const ACTIONS: ActionConfig[] = [
  {
    action: "validate",
    label: "Validate",
    icon: <Check className="size-3.5" />,
    className:
      "text-green-600 hover:bg-green-500/10 hover:text-green-600 dark:text-green-400",
    show: (s) => s !== "VALIDATED",
  },
  {
    action: "false-positive",
    label: "Mark false positive",
    icon: <X className="size-3.5" />,
    className: "text-muted-foreground hover:bg-muted hover:text-foreground",
    show: (s) => s !== "FALSE_POSITIVE",
  },
  {
    action: "reopen",
    label: "Reopen",
    icon: <RotateCcw className="size-3.5" />,
    className: "text-blue-600 hover:bg-blue-500/10 hover:text-blue-600",
    show: (s) => s !== "NEEDS_REVIEW",
  },
];

/**
 * Review controls for a finding. `circular` renders icon-only round buttons
 * with tooltips (for dense table rows); `full` renders labelled buttons (for
 * the detail sheet footer). Actions that don't apply to the current status are
 * hidden so a validated finding doesn't offer "validate" again.
 */
export type ReviewSubmit = (
  finding: ZapFinding,
  action: FindingAction,
  reason: string,
) => void;

export function FindingActions({
  finding,
  busy,
  onReview,
  variant = "circular",
  disabled = false,
}: {
  finding: ZapFinding;
  busy: string | null;
  onReview: ReviewSubmit;
  variant?: "circular" | "full";
  disabled?: boolean;
}) {
  const [pending, setPending] = React.useState<ActionConfig | null>(null);
  const [reason, setReason] = React.useState("");
  const visible = ACTIONS.filter((a) => a.show(finding.status));

  function submit() {
    if (!pending) return;
    onReview(finding, pending.action, reason.trim());
    setPending(null);
    setReason("");
  }

  const buttons =
    variant === "full" ? (
      <div className="flex w-full gap-2">
        {visible.map((a) => {
          const isBusy = busy === `${a.action}:${finding.id}`;
          return (
            <Button
              key={a.action}
              variant="outline"
              className={cn("flex-1", a.className)}
              disabled={disabled || isBusy}
              onClick={() => setPending(a)}
            >
              {isBusy ? <Loader2 className="size-4 animate-spin" /> : a.icon}
              {a.label}
            </Button>
          );
        })}
      </div>
    ) : (
      <div className="flex items-center justify-end gap-1">
        {visible.map((a) => {
          const isBusy = busy === `${a.action}:${finding.id}`;
          return (
            <Tooltip key={a.action}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className={cn("rounded-full", a.className)}
                  disabled={disabled || isBusy}
                  onClick={(event) => {
                    event.stopPropagation();
                    setPending(a);
                  }}
                  aria-label={a.label}
                >
                  {isBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    a.icon
                  )}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{a.label}</TooltipContent>
            </Tooltip>
          );
        })}
      </div>
    );

  return (
    <>
      {buttons}
      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPending(null);
            setReason("");
          }
        }}
      >
        <AlertDialogContent onClick={(e) => e.stopPropagation()}>
          <AlertDialogHeader>
            <AlertDialogTitle>{pending?.label} finding</AlertDialogTitle>
            <AlertDialogDescription>
              Add a short reason — it is recorded on the project activity log.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for this review decision…"
            rows={3}
            autoFocus
          />
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={reason.trim().length === 0}
              onClick={submit}
            >
              {pending?.label}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function CopyUrl({
  url,
  label,
  className,
}: {
  url: string;
  label?: React.ReactNode;
  className?: string;
}) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("URL copied.");
    } catch {
      toast.error("Could not copy URL.");
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      className={cn(
        "break-all text-left font-mono text-xs text-muted-foreground hover:text-foreground",
        className,
      )}
      title="Copy URL"
    >
      {label ?? url}
    </button>
  );
}

function DetailField({
  label,
  icon,
  children,
}: {
  label: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </Label>
      <div className="min-w-0 break-words rounded-2xl border bg-muted/30 px-3 py-2 text-sm">
        {children}
      </div>
    </div>
  );
}

function EmptyValue() {
  return <span className="text-muted-foreground">—</span>;
}

function ClassificationLink({
  kind,
  id,
}: {
  kind: "CWE" | "WASC";
  id: number | null;
}) {
  if (!id) return <EmptyValue />;

  const href =
    kind === "CWE"
      ? `https://cwe.mitre.org/data/definitions/${id}.html`
      : `https://www.cgisecurity.com/whitehat-mirror/WASC-${id}`;

  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 text-primary hover:underline"
    >
      {kind}-{id}
      <ExternalLink className="size-3" />
    </a>
  );
}

function SheetCard({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {icon}
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">{children}</CardContent>
    </Card>
  );
}

function ReferenceList({ reference }: { reference: string }) {
  const links = reference.split(/\s+/).filter((ref) => ref.startsWith("http"));

  if (links.length > 0) {
    return (
      <div className="space-y-2">
        {links.map((ref) => (
          <a
            key={ref}
            href={ref}
            target="_blank"
            rel="noreferrer"
            className="flex items-start gap-1 break-all text-xs text-primary hover:underline"
          >
            <ExternalLink className="mt-0.5 size-3 shrink-0" />
            {ref}
          </a>
        ))}
      </div>
    );
  }

  return (
    <p className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
      {reference}
    </p>
  );
}

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

/**
 * Rich, reusable detail sheet for a single ZAP finding. Used by both the scan
 * detail page and the global findings page so review UX stays consistent.
 */
export function FindingDetailSheet({
  finding,
  open,
  onOpenChange,
  busy,
  onReview,
  canReview = true,
}: {
  finding: ZapFinding | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  busy: string | null;
  onReview: ReviewSubmit;
  canReview?: boolean;
}) {
  const method = finding?.method ?? "GET";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="flex h-dvh w-full flex-col overflow-hidden p-0 sm:max-w-2xl lg:max-w-3xl">
        {finding ? (
          <>
            {/* ── Header — matches admin/users sheet design ─────────────── */}
            <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
              <div className="flex items-start gap-4">
                <span
                  className={cn(
                    "flex size-16 shrink-0 items-center justify-center rounded-2xl border ring-1 ring-border",
                    RISK_CLASS[finding.risk],
                  )}
                >
                  <Bug className="size-6" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SheetTitle className="truncate text-xl">
                      {finding.title}
                    </SheetTitle>
                    <FindingRiskBadge risk={finding.risk} />
                  </div>

                  <SheetDescription className="mt-1 flex items-center gap-1.5">
                    <Link2 className="size-3.5" />
                    <span className="truncate">{finding.target.name}</span>
                  </SheetDescription>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <FindingStatusBadge status={finding.status} />
                    <Badge
                      variant="secondary"
                      className="gap-1 rounded-xl capitalize"
                    >
                      {finding.confidence.toLowerCase()} confidence
                    </Badge>
                    <Badge variant="outline" className="rounded-xl font-mono">
                      {method}
                    </Badge>
                    <FindingScanBadges
                      scanMode={finding.scanMode}
                      method={finding.method}
                      authContext={finding.authContext}
                      protectedRoute={finding.protectedRoute}
                      className="rounded-xl"
                    />
                    <AiPriorityBadge ai={finding.ai} />
                  </div>

                  <CopyUrl
                    url={`${method} ${finding.displayUrl}`}
                    label={
                      <>
                        <span className="font-semibold text-foreground">
                          {method}
                        </span>{" "}
                        {finding.displayUrl}
                      </>
                    }
                    className="mt-3 block rounded-2xl border bg-background/80 px-3 py-2"
                  />
                </div>
              </div>
            </SheetHeader>

            <ScrollArea className="min-h-0 flex-1">
              <div className="p-6">
                <Tabs defaultValue="request" className="w-full">
                  <TabsList className="grid h-9 w-full grid-cols-4 rounded-xl">
                    <TabsTrigger
                      value="request"
                      className="h-full min-w-0 px-2 text-sm"
                    >
                      Request
                    </TabsTrigger>
                    <TabsTrigger
                      value="analysis"
                      className="h-full min-w-0 px-2 text-sm"
                    >
                      Scanner
                    </TabsTrigger>
                    <TabsTrigger
                      value="ai"
                      className="h-full min-w-0 px-2 text-sm"
                    >
                      AI triage
                    </TabsTrigger>
                    <TabsTrigger
                      value="metadata"
                      className="h-full min-w-0 px-2 text-sm"
                    >
                      Metadata
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="ai" className="mt-4 space-y-4">
                    {/*
                      The sheet keeps its quick-look job. Reviewing a finding
                      means holding the scanner facts, the AI's reasoning trace,
                      the verification plan and the decision form at once, and
                      they do not fit side by side in a drawer — so the review
                      surface is a page, and this links to it (Gate G11).
                    */}
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/20 p-4">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">
                          Review this finding
                        </p>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                          The AI verdict, its reasoning, what to check by hand,
                          and where you record your decision.
                        </p>
                      </div>
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/findings/${finding.id}`}>
                          Open review
                          <ArrowUpRight className="size-4" />
                        </Link>
                      </Button>
                    </div>

                    <FindingAiPanel ai={finding.ai} />
                  </TabsContent>

                  <TabsContent value="request" className="mt-4 space-y-4">
                    <SheetCard
                      icon={<Link2 className="size-4" />}
                      title="Affected request"
                      description="Where the scanner observed the issue."
                    >
                      <DetailField label="URL">
                        <div className="flex items-start justify-between gap-3">
                          <CopyUrl url={finding.displayUrl} />
                          <a
                            href={finding.displayUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-0.5 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary hover:underline"
                          >
                            Open
                            <ExternalLink className="size-3" />
                          </a>
                        </div>
                      </DetailField>
                      {finding.displayUrl !== finding.url ? (
                        <DetailField label="ZAP host (forensic)">
                          <CopyUrl url={finding.url} />
                        </DetailField>
                      ) : null}
                      <div className="grid gap-4 sm:grid-cols-2">
                        <DetailField label="Method">{method}</DetailField>
                        <DetailField label="Parameter">
                          {finding.parameter ?? <EmptyValue />}
                        </DetailField>
                      </div>
                      <DetailField label="Target">
                        {finding.target.name}
                      </DetailField>
                      {finding.evidence ? (
                        <DetailField label="Evidence">
                          <code className="block max-h-44 overflow-auto rounded-xl bg-background px-3 py-2 font-mono text-xs">
                            {finding.evidence}
                          </code>
                        </DetailField>
                      ) : null}
                    </SheetCard>
                  </TabsContent>

                  <TabsContent value="analysis" className="mt-4 space-y-4">
                    <SheetCard
                      icon={<FileText className="size-4" />}
                      title="Analysis"
                      description="Scanner explanation and remediation guidance."
                    >
                      <DetailField label="Description">
                        {finding.description ? (
                          <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">
                            {finding.description}
                          </p>
                        ) : (
                          <EmptyValue />
                        )}
                      </DetailField>
                      <DetailField
                        label="Solution"
                        icon={<Wrench className="size-3.5" />}
                      >
                        {finding.solution ? (
                          <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">
                            {finding.solution}
                          </p>
                        ) : (
                          <EmptyValue />
                        )}
                      </DetailField>
                    </SheetCard>
                  </TabsContent>

                  <TabsContent value="metadata" className="mt-4 space-y-4">
                    <SheetCard
                      icon={<Fingerprint className="size-4" />}
                      title="Classification"
                      description="External identifiers and scanner metadata."
                    >
                      <div className="grid gap-4 sm:grid-cols-2">
                        <DetailField label="CWE">
                          <ClassificationLink kind="CWE" id={finding.cweId} />
                        </DetailField>
                        <DetailField label="WASC">
                          <ClassificationLink kind="WASC" id={finding.wascId} />
                        </DetailField>
                        <DetailField label="ZAP plugin">
                          {finding.zapPluginId ?? <EmptyValue />}
                        </DetailField>
                        <DetailField label="Source">
                          {finding.source}
                        </DetailField>
                      </div>
                      <DetailField label="Scan execution">
                        <span className="font-mono text-xs">
                          {finding.scanExecutionId}
                        </span>
                      </DetailField>
                      {finding.reference ? (
                        <DetailField label="References">
                          <ReferenceList reference={finding.reference} />
                        </DetailField>
                      ) : null}
                    </SheetCard>

                    <SheetCard
                      icon={<CalendarDays className="size-4" />}
                      title="Timeline"
                      description="Review state changes for this finding."
                    >
                      <div className="grid gap-4 sm:grid-cols-2">
                        <DetailField label="First seen">
                          {formatDate(finding.firstSeenAt)}
                        </DetailField>
                        <DetailField label="Last seen">
                          {formatDate(finding.lastSeenAt)}
                        </DetailField>
                      </div>
                      {finding.validatedAt ||
                      finding.falsePositiveAt ||
                      finding.reopenedAt ? (
                        <>
                          <Separator />
                          <div className="grid gap-4 sm:grid-cols-2">
                            {finding.validatedAt ? (
                              <DetailField label="Validated">
                                {formatDate(finding.validatedAt)}
                              </DetailField>
                            ) : null}
                            {finding.falsePositiveAt ? (
                              <DetailField label="False positive">
                                {formatDate(finding.falsePositiveAt)}
                              </DetailField>
                            ) : null}
                            {finding.reopenedAt ? (
                              <DetailField label="Reopened">
                                {formatDate(finding.reopenedAt)}
                              </DetailField>
                            ) : null}
                          </div>
                        </>
                      ) : null}
                    </SheetCard>
                  </TabsContent>
                </Tabs>
              </div>
            </ScrollArea>

            {canReview ? (
              <SheetFooter className="border-t bg-background p-4">
                <div className="flex w-full gap-2">
                  <FindingActions
                    finding={finding}
                    busy={busy}
                    onReview={onReview}
                    variant="full"
                  />
                </div>
              </SheetFooter>
            ) : null}
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
