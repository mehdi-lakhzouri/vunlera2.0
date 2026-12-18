"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import {
  CalendarClock,
  Copy,
  FolderOpen,
  Layers3,
  Link2,
  Loader2,
  FileDown,
  MoreHorizontal,
  RefreshCw,
  ScanLine,
  StopCircle,
  Target,
  User,
} from "lucide-react";
import type { ScanExecution, ScanExecutionStatus } from "@/lib/api/types";
import {
  formatScanStatusLabel,
  RUNNING_SCAN_STATUSES,
  SCAN_STATUS_BADGE_CLASS,
} from "@/lib/scans/status";
import { cn } from "@/lib/utils";
import { formatDate } from "./scan-risk-meta";

export function ScanStatusBadge({ status }: { status: ScanExecutionStatus }) {
  const isRunning = RUNNING_SCAN_STATUSES.has(status);
  return (
    <Badge
      variant="outline"
      className={cn("gap-1.5 text-xs", SCAN_STATUS_BADGE_CLASS[status])}
    >
      {isRunning && (
        <span className="relative flex size-1.5" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-60" />
          <span className="relative inline-flex size-1.5 rounded-full bg-current" />
        </span>
      )}
      {formatScanStatusLabel(status)}
    </Badge>
  );
}

async function copyText(value: string, message: string) {
  try {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  } catch {
    toast.error("Could not copy to clipboard.");
  }
}

/**
 * Compact operational header: breadcrumb, identity, status semantics and the
 * execution-level actions. Cancellation is destructive and always confirms.
 */
export function ScanDetailHeader({
  scan,
  projectName,
  canCancel,
  busy,
  onRefresh,
  onCancel,
  onOpenDiscoveredUrls,
  onGenerateReport,
}: {
  scan: ScanExecution;
  projectName: string | null;
  canCancel: boolean;
  busy: string | null;
  onRefresh: () => void;
  onCancel: () => void;
  onOpenDiscoveredUrls: () => void;
  /** Omitted for callers who may not export (VIEWERs), hiding the action. */
  onGenerateReport?: () => void;
}) {
  const [confirmCancel, setConfirmCancel] = React.useState(false);
  const cancelPending = scan.cancelRequestedAt !== null;

  return (
    <header className="space-y-3">
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem>
            <BreadcrumbLink asChild>
              <Link href="/scans">Scans</Link>
            </BreadcrumbLink>
          </BreadcrumbItem>
          <BreadcrumbSeparator />
          <BreadcrumbItem>
            <BreadcrumbPage className="max-w-56 truncate">
              {scan.target.name}
            </BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="truncate text-xl font-semibold tracking-tight">
              {scan.target.name}
            </h1>
            <ScanStatusBadge status={scan.status} />
            <Badge variant="outline">
              {scan.activeScan ? "ACTIVE" : "PASSIVE"}
            </Badge>
            {scan.authenticatedScan?.authProven === true ? (
              <Badge
                variant="outline"
                className="border-green-500/30 bg-green-500/10 text-green-600"
              >
                AUTHENTICATED
              </Badge>
            ) : scan.authenticatedScan?.profileAttached ? (
              <Badge
                variant="outline"
                className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
              >
                AUTH UNPROVEN
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-muted text-muted-foreground">
                ANONYMOUS
              </Badge>
            )}
            {scan.activeScan ? (
              <Badge variant="secondary">
                {scan.activeScan.candidateMode === "REQUEST"
                  ? "Request body"
                  : "GET"}
              </Badge>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5">
              <Layers3 className="size-3.5 shrink-0" aria-hidden="true" />
              {scan.scope.name}
            </span>
            <span className="flex items-center gap-1.5">
              <ScanLine className="size-3.5 shrink-0" aria-hidden="true" />
              {scan.scanProfile.name}
            </span>
            {projectName && (
              <span className="flex items-center gap-1.5">
                <FolderOpen className="size-3.5 shrink-0" aria-hidden="true" />
                {projectName}
              </span>
            )}
            {scan.requestedBy && (
              <span className="flex items-center gap-1.5">
                <User className="size-3.5 shrink-0" aria-hidden="true" />
                {scan.requestedBy.displayName}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
              Queued {formatDate(scan.queuedAt)}
            </span>
          </div>

          <div className="flex items-center gap-1">
            <span className="font-mono text-[11px] text-muted-foreground/70">
              {scan.id}
            </span>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="size-6"
                  aria-label="Copy scan ID"
                  onClick={() => void copyText(scan.id, "Scan ID copied.")}
                >
                  <Copy className="size-3" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Copy scan ID</TooltipContent>
            </Tooltip>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={busy === "refresh"}
            onClick={onRefresh}
          >
            <RefreshCw
              className={cn("size-4", busy === "refresh" && "animate-spin")}
            />
            Refresh
          </Button>
          {canCancel && (
            <Button
              variant="outline"
              size="sm"
              className="text-destructive"
              disabled={busy === "cancel" || cancelPending}
              onClick={() => setConfirmCancel(true)}
            >
              {busy === "cancel" ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <StopCircle className="size-4" />
              )}
              {cancelPending ? "Cancelling…" : "Cancel"}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon-sm" aria-label="More actions">
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {onGenerateReport && (
                <>
                  <DropdownMenuLabel>Export</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={onGenerateReport}>
                    <FileDown className="size-4" /> Generate report
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              )}
              <DropdownMenuLabel>Navigate</DropdownMenuLabel>
              <DropdownMenuItem onSelect={onOpenDiscoveredUrls}>
                <Link2 className="size-4" /> Discovered URLs page
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/targets/${scan.target.id}`}>
                  <Target className="size-4" /> Open target workspace
                </Link>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <Link href={`/projects/${scan.projectId}`}>
                  <FolderOpen className="size-4" /> Open project
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => void copyText(scan.id, "Scan ID copied.")}
              >
                <Copy className="size-4" /> Copy scan ID
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel this scan?"
        description="The worker stops cooperatively at the next safe checkpoint. Findings and URLs already collected are kept, but the execution cannot be resumed."
        confirmLabel="Cancel scan"
        cancelLabel="Keep running"
        destructive
        onConfirm={onCancel}
      />
    </header>
  );
}
