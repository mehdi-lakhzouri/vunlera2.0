"use client";

import * as React from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { ArrowRight, FileSearch, ListTree, ScrollText } from "lucide-react";
import {
  FindingRiskBadge,
  FindingStatusBadge,
} from "@/components/findings/finding-detail-sheet";
import { DiscoveryCard } from "./scan-discovery-card";
import { ScanAuthSummaryCard } from "./scan-auth-summary-card";
import { InfoRow } from "./scan-info-row";
import { formatDate, RISK_ORDER } from "./scan-risk-meta";
import type {
  FindingRisk,
  ScanExecution,
  ScanLog,
  ZapFinding,
} from "@/lib/api/types";
import { formatScanStatusLabel } from "@/lib/scans/status";

const LOG_LEVEL_CLASS: Record<ScanLog["level"], string> = {
  INFO: "bg-muted text-muted-foreground",
  WARN: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-500",
  ERROR: "border-destructive/40 bg-destructive/10 text-destructive",
};

/**
 * At-a-glance workspace tab: execution identity, discovery evidence, the most
 * severe findings and the latest execution events, each linking to the full
 * dataset in its own tab.
 */
export function ScanOverviewTab({
  scan,
  projectName,
  logs,
  findings,
  onOpenLogs,
  onOpenFindings,
  onOpenFinding,
  onOpenUrls,
  onOpenSourceScan,
}: {
  scan: ScanExecution;
  projectName: string | null;
  logs: ScanLog[];
  findings: ZapFinding[];
  onOpenLogs: () => void;
  onOpenFindings: () => void;
  onOpenFinding: (finding: ZapFinding) => void;
  onOpenUrls: () => void;
  onOpenSourceScan: (scanId: string) => void;
}) {
  const topFindings = React.useMemo(() => {
    const rank = new Map<FindingRisk, number>(
      RISK_ORDER.map((risk, index) => [risk, index]),
    );
    return [...findings]
      .sort(
        (a, b) => (rank.get(a.risk) ?? RISK_ORDER.length) - (rank.get(b.risk) ?? RISK_ORDER.length),
      )
      .slice(0, 5);
  }, [findings]);

  const latestLogs = React.useMemo(() => logs.slice(-5).reverse(), [logs]);

  return (
    <div className="grid items-start gap-4 xl:grid-cols-2">
      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <ListTree className="size-4 text-primary" aria-hidden="true" />
              Execution summary
            </CardTitle>
            <CardDescription>
              What this execution scanned and under which profile.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <InfoRow
              label="Target"
              value={scan.target.name}
            />
            <InfoRow label="Scope" value={scan.scope.name} />
            <InfoRow
              label="Profile"
              value={`${scan.scanProfile.name} (${scan.scanProfile.code})`}
            />
            <InfoRow label="Project" value={projectName ?? scan.projectId} />
            <InfoRow
              label="Requested by"
              value={scan.requestedBy?.displayName ?? "System"}
            />
            <Separator />
            <InfoRow label="Created" value={formatDate(scan.createdAt)} />
            <InfoRow label="Queued" value={formatDate(scan.queuedAt)} />
            <InfoRow label="Started" value={formatDate(scan.startedAt)} />
            <InfoRow label="Finished" value={formatDate(scan.finishedAt)} />
            {scan.zapSpiderScanId && (
              <>
                <Separator />
                <InfoRow label="ZAP spider run id" value={scan.zapSpiderScanId} />
              </>
            )}
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild variant="outline" size="sm">
                <Link href={`/targets/${scan.target.id}`}>
                  Open target workspace
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href={`/projects/${scan.projectId}`}>Open project</Link>
              </Button>
            </div>
          </CardContent>
        </Card>

        <ScanAuthSummaryCard auth={scan.authenticatedScan} />

        {scan.discovery && (
          <DiscoveryCard
            discovery={scan.discovery}
            onOpenUrls={onOpenUrls}
            activeSourceScanId={scan.activeScan?.discoverySourceScanId ?? null}
            onOpenSourceScan={() => {
              const sourceId = scan.activeScan?.discoverySourceScanId;
              if (sourceId) onOpenSourceScan(sourceId);
            }}
          />
        )}
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <FileSearch className="size-4 text-primary" aria-hidden="true" />
                Highest-priority findings
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={onOpenFindings}>
                View all
                <ArrowRight className="size-4" />
              </Button>
            </div>
            <CardDescription>
              The most severe imported findings for this execution.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {topFindings.length === 0 ? (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                No findings imported yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {topFindings.map((finding) => (
                  <li key={finding.id}>
                    <button
                      type="button"
                      onClick={() => onOpenFinding(finding)}
                      className="flex w-full items-center gap-3 rounded-xl border bg-muted/20 px-3 py-2 text-left transition-colors hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <FindingRiskBadge risk={finding.risk} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {finding.title}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">
                          {finding.method ?? "GET"} {finding.displayUrl}
                        </span>
                      </span>
                      <FindingStatusBadge status={finding.status} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <ScrollText className="size-4 text-primary" aria-hidden="true" />
                Latest events
              </CardTitle>
              <Button variant="ghost" size="sm" onClick={onOpenLogs}>
                View logs
                <ArrowRight className="size-4" />
              </Button>
            </div>
            <CardDescription>
              The most recent execution log entries.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {latestLogs.length === 0 ? (
              <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
                No log entries yet.
              </p>
            ) : (
              <ul className="space-y-2">
                {latestLogs.map((log) => (
                  <li
                    key={log.id}
                    className="flex items-start gap-2 rounded-xl border bg-muted/20 px-3 py-2"
                  >
                    <Badge
                      variant="outline"
                      className={LOG_LEVEL_CLASS[log.level]}
                    >
                      {log.level}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{log.message}</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        {log.phase ? `${formatScanStatusLabel(log.phase)} · ` : ""}
                        {formatDate(log.createdAt)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
