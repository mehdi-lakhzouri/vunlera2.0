"use client";

import * as React from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Bug, Link2, Import, Crosshair } from "lucide-react";
import type { FindingRisk, ScanExecution, ZapFinding } from "@/lib/scanning/types";
import { cn } from "@/lib/utils";
import { RISK_CLASS, RISK_ORDER, resolveRiskSummary } from "./scan-risk-meta";

const RISK_LABEL: Record<FindingRisk, string> = {
  CRITICAL: "Critical",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
  INFO: "Info",
};

/**
 * Compact metric strip fed exclusively by backend counters. Every metric that
 * has a matching dataset on the page navigates to it (findings tab, severity
 * filter, discovered-URLs tab).
 */
export function ScanKpiStrip({
  scan,
  findings,
  onOpenFindings,
  onOpenUrls,
}: {
  scan: ScanExecution;
  findings: ZapFinding[];
  onOpenFindings: (risk?: FindingRisk) => void;
  onOpenUrls: () => void;
}) {
  const riskSummary = resolveRiskSummary(scan.riskSummary, findings);
  const discoveredUrls = scan.discovery?.totalDiscoveredUrls ?? null;
  const active = scan.activeScan;

  return (
    <Card>
      <CardContent className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <KpiItem
            icon={<Bug className="size-4" aria-hidden="true" />}
            label="Findings"
            value={scan.findingsCount.toLocaleString()}
            onClick={() => onOpenFindings()}
            actionLabel="Open findings tab"
          />
          <KpiItem
            icon={<Link2 className="size-4" aria-hidden="true" />}
            label="Discovered URLs"
            value={discoveredUrls === null ? "—" : discoveredUrls.toLocaleString()}
            onClick={discoveredUrls === null ? undefined : onOpenUrls}
            actionLabel="Open discovered URLs tab"
          />
          <KpiItem
            icon={<Import className="size-4" aria-hidden="true" />}
            label="Alerts imported"
            value={scan.totalAlertsImported.toLocaleString()}
          />
          {active ? (
            <KpiItem
              icon={<Crosshair className="size-4" aria-hidden="true" />}
              label="Candidates attacked"
              value={`${active.completedCandidates}/${active.candidateCount}`}
            />
          ) : (
            <KpiItem
              icon={<Crosshair className="size-4" aria-hidden="true" />}
              label="Started by"
              value={scan.requestedBy?.displayName ?? "System"}
            />
          )}
        </div>

        <Separator />

        <div
          className="flex flex-wrap items-center gap-1.5"
          aria-label="Findings by severity"
        >
          {RISK_ORDER.map((risk) => (
            <button
              key={risk}
              type="button"
              onClick={() => onOpenFindings(risk)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-2xl border px-2.5 py-1 text-xs transition-colors hover:opacity-80 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                RISK_CLASS[risk],
              )}
              aria-label={`${RISK_LABEL[risk]}: ${riskSummary[risk]} findings — filter findings tab`}
            >
              {RISK_LABEL[risk]}
              <span className="font-semibold tabular-nums">
                {riskSummary[risk]}
              </span>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function KpiItem({
  icon,
  label,
  value,
  onClick,
  actionLabel,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  onClick?: () => void;
  actionLabel?: string;
}) {
  const body = (
    <>
      <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className="mt-1 truncate text-lg font-semibold tabular-nums">{value}</p>
    </>
  );

  if (!onClick) {
    return <div className="min-w-0 rounded-xl px-2 py-1.5">{body}</div>;
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={actionLabel}
      className="min-w-0 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {body}
    </button>
  );
}
