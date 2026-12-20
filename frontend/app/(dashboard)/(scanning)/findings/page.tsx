"use client";

import * as React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { FindingDetailSheet } from "@/components/findings/finding-detail-sheet";
import { FindingsSummaryCards, RISKS } from "@/components/findings/list/findings-summary-cards";
import {
  FindingsFiltersToolbar,
  type FindingsViewMode,
} from "@/components/findings/list/findings-filters-toolbar";
import { FindingsDataTable } from "@/components/findings/list/findings-table";
import { FindingCardsView } from "@/components/findings/list/findings-cards-view";
import { findingsApi, scanExecutionsApi } from "@/lib/sample-data";
import type {
  FindingConfidence,
  FindingRisk,
  ZapFinding,
  ZapFindingStatus,
} from "@/lib/scanning/types";
import { cn } from "@/lib/utils";
import { RefreshCw } from "lucide-react";

const NO_FINDINGS: ZapFinding[] = [];

export default function FindingsPage() {
  const [selectedFinding, setSelectedFinding] = React.useState<ZapFinding | null>(
    null,
  );
  const [search, setSearch] = React.useState("");
  const [risk, setRisk] = React.useState<FindingRisk | "ALL">("ALL");
  const [confidence, setConfidence] =
    React.useState<FindingConfidence | "ALL">("ALL");
  const [status, setStatus] = React.useState<ZapFindingStatus | "ALL">("ALL");
  const [aiVerdict, setAiVerdict] = React.useState<
    | "ALL"
    | "TRUE_POSITIVE"
    | "FALSE_POSITIVE"
    | "INCONCLUSIVE"
    | "NO_VERDICT"
  >("ALL");
  const [scanId, setScanId] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [projectId, setProjectId] = React.useState("");
  const [targetId, setTargetId] = React.useState("");
  const [viewMode, setViewMode] = React.useState<FindingsViewMode>("table");

  const filters = {
    search: search.trim() || undefined,
    projectId: projectId.trim() || undefined,
    targetId: targetId.trim() || undefined,
    scanId: scanId || undefined,
    risk: risk === "ALL" ? undefined : risk,
    confidence: confidence === "ALL" ? undefined : confidence,
    status: status === "ALL" ? undefined : status,
    aiVerdict: aiVerdict === "ALL" ? undefined : aiVerdict,
  };
  const { data, isPending, isFetching, refetch } = useQuery({
    queryKey: ["scanning", "findings", filters, page],
    queryFn: () => findingsApi.list({ ...filters, page }),
    placeholderData: keepPreviousData,
  });
  const findings = data?.data ?? NO_FINDINGS;
  const pagination = data?.pagination;

  const { data: scans } = useQuery({
    queryKey: ["scanning", "scans"],
    queryFn: () => scanExecutionsApi.list(),
  });

  /** Another filter starts again from the first page. */
  const fromFirstPage =
    <Value,>(change: (value: Value) => void) =>
    (value: Value) => {
      change(value);
      setPage(1);
    };

  const counts = React.useMemo(
    () =>
      RISKS.reduce<Record<FindingRisk, number>>((acc, item) => {
        acc[item] = findings.filter((finding) => finding.risk === item).length;
        return acc;
      }, { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 }),
    [findings],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Findings</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Review imported ZAP alerts before treating them as validated vulnerabilities.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={isFetching}
          onClick={() => void refetch()}
        >
          <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
          Refresh
        </Button>
      </div>

      <FindingsSummaryCards counts={counts} />

      <FindingsFiltersToolbar
        search={search}
        onSearchChange={fromFirstPage(setSearch)}
        risk={risk}
        onRiskChange={fromFirstPage(setRisk)}
        confidence={confidence}
        onConfidenceChange={fromFirstPage(setConfidence)}
        status={status}
        onStatusChange={fromFirstPage(setStatus)}
        aiVerdict={aiVerdict}
        onAiVerdictChange={fromFirstPage(setAiVerdict)}
        scanId={scanId}
        onScanIdChange={fromFirstPage(setScanId)}
        scans={scans?.data ?? []}
        projectId={projectId}
        onProjectIdChange={fromFirstPage(setProjectId)}
        targetId={targetId}
        onTargetIdChange={fromFirstPage(setTargetId)}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        loading={isPending}
        resultCount={pagination?.totalItems ?? findings.length}
        page={pagination?.page ?? page}
        totalPages={pagination?.totalPages ?? 1}
        onPageChange={setPage}
      />

      {viewMode === "table" ? (
        <FindingsDataTable
          findings={findings}
          loading={isPending}
          onOpen={setSelectedFinding}
        />
      ) : (
        <FindingCardsView
          findings={findings}
          loading={isPending}
          onOpen={setSelectedFinding}
        />
      )}

      <FindingDetailSheet
        finding={selectedFinding}
        open={selectedFinding !== null}
        onOpenChange={(o) => !o && setSelectedFinding(null)}
      />
    </div>
  );
}
