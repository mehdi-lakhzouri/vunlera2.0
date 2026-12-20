"use client";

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
import { PendingAction } from "@/components/scanning/pending-action";
import {
  CalendarClock,
  Copy,
  FolderOpen,
  Layers3,
  Link2,
  FileDown,
  MoreHorizontal,
  RefreshCw,
  ScanLine,
  StopCircle,
  Target,
  User,
} from "lucide-react";
import type { ScanExecution, ScanExecutionStatus } from "@/lib/scanning/types";
import {
  formatScanStatusLabel,
  RUNNING_SCAN_STATUSES,
  SCAN_STATUS_BADGE_CLASS,
  TERMINAL_SCAN_STATUSES,
} from "@/lib/scans/status";
import { cn } from "@/lib/utils";
import { formatDate } from "./scan-risk-meta";

function ScanStatusBadge({ status }: { status: ScanExecutionStatus }) {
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
 * execution-level actions.
 */
export function ScanDetailHeader({
  scan,
  projectName,
  refreshing,
  onRefresh,
  onOpenDiscoveredUrls,
  onGenerateReport,
}: {
  scan: ScanExecution;
  projectName: string | null;
  refreshing: boolean;
  onRefresh: () => void;
  onOpenDiscoveredUrls: () => void;
  /** Omitted for callers who may not export (VIEWERs), hiding the action. */
  onGenerateReport?: () => void;
}) {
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
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw
              className={cn("size-4", refreshing && "animate-spin")}
            />
            Refresh
          </Button>
          {!TERMINAL_SCAN_STATUSES.has(scan.status) && (
            <PendingAction
              variant="outline"
              size="sm"
              className="text-destructive"
            >
              <StopCircle className="size-4" />
              Cancel
            </PendingAction>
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
    </header>
  );
}
