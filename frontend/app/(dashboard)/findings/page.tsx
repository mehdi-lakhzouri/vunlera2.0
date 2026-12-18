"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  FindingDetailSheet,
  type FindingAction,
} from "@/components/findings/finding-detail-sheet";
import { FindingsSummaryCards, RISKS } from "@/components/findings/list/findings-summary-cards";
import {
  FindingsFiltersToolbar,
  type FindingsViewMode,
} from "@/components/findings/list/findings-filters-toolbar";
import { FindingsDataTable } from "@/components/findings/list/findings-table";
import { FindingCardsView } from "@/components/findings/list/findings-cards-view";
import { ApiError } from "@/lib/api/client";
import { findingsApi, scanExecutionsApi } from "@/lib/api/endpoints";
import type {
  FindingConfidence,
  FindingRisk,
  PaginationMeta,
  ScanExecution,
  ZapFinding,
  ZapFindingStatus,
} from "@/lib/api/types";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";

function errMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export default function FindingsPage() {
  const [findings, setFindings] = React.useState<ZapFinding[]>([]);
  const [selectedFinding, setSelectedFinding] = React.useState<ZapFinding | null>(
    null,
  );
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState<string | null>(null);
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
  const [scans, setScans] = React.useState<ScanExecution[]>([]);
  const [page, setPage] = React.useState(1);
  const [pagination, setPagination] = React.useState<PaginationMeta | null>(null);
  const [projectId, setProjectId] = React.useState("");
  const [targetId, setTargetId] = React.useState("");
  const [viewMode, setViewMode] = React.useState<FindingsViewMode>("table");

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const { data, pagination: nextPagination } = await findingsApi.list({
        search: search.trim() || undefined,
        projectId: projectId.trim() || undefined,
        targetId: targetId.trim() || undefined,
        scanId: scanId || undefined,
        risk: risk === "ALL" ? undefined : risk,
        confidence: confidence === "ALL" ? undefined : confidence,
        status: status === "ALL" ? undefined : status,
        aiVerdict: aiVerdict === "ALL" ? undefined : aiVerdict,
        page,
        limit: 100,
      });
      setFindings(data);
      setPagination(nextPagination ?? null);
    } catch (error) {
      toast.error(errMessage(error, "Could not load findings."));
    } finally {
      setLoading(false);
    }
  }, [
    aiVerdict,
    confidence,
    page,
    projectId,
    risk,
    scanId,
    search,
    status,
    targetId,
  ]);

  React.useEffect(() => {
    void scanExecutionsApi
      .list({ limit: 100, sortOrder: "desc" })
      .then(({ data }) => setScans(data))
      .catch(() => setScans([]));
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPage(1);
  }, [aiVerdict, confidence, projectId, risk, scanId, search, status, targetId]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function reviewFinding(
    finding: ZapFinding,
    action: FindingAction,
    reason: string,
  ) {
    setBusy(`${action}:${finding.id}`);
    try {
      const response =
        action === "validate"
          ? await findingsApi.validate(finding.projectId, finding.id, reason)
          : action === "false-positive"
            ? await findingsApi.markFalsePositive(
                finding.projectId,
                finding.id,
                reason,
              )
            : await findingsApi.reopen(finding.projectId, finding.id, reason);
      setFindings((current) =>
        current.map((item) =>
          item.id === response.data.id ? response.data : item,
        ),
      );
      setSelectedFinding((current) =>
        current?.id === response.data.id ? response.data : current,
      );
      toast.success("Finding updated.");
    } catch (error) {
      toast.error(errMessage(error, "Could not update finding."));
    } finally {
      setBusy(null);
    }
  }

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
        <Button variant="outline" size="sm" disabled={loading} onClick={load}>
          {loading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <RefreshCw className="size-4" />
          )}
          Refresh
        </Button>
      </div>

      <FindingsSummaryCards counts={counts} />

      <FindingsFiltersToolbar
        search={search}
        onSearchChange={setSearch}
        risk={risk}
        onRiskChange={setRisk}
        confidence={confidence}
        onConfidenceChange={setConfidence}
        status={status}
        onStatusChange={setStatus}
        aiVerdict={aiVerdict}
        onAiVerdictChange={setAiVerdict}
        scanId={scanId}
        onScanIdChange={setScanId}
        scans={scans}
        projectId={projectId}
        onProjectIdChange={setProjectId}
        targetId={targetId}
        onTargetIdChange={setTargetId}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        loading={loading}
        resultCount={pagination?.totalItems ?? findings.length}
        page={pagination?.page ?? page}
        totalPages={pagination?.totalPages ?? 1}
        onPageChange={setPage}
      />

      {viewMode === "table" ? (
        <FindingsDataTable
          findings={findings}
          loading={loading}
          onOpen={setSelectedFinding}
        />
      ) : (
        <FindingCardsView
          findings={findings}
          loading={loading}
          busy={busy}
          onReview={reviewFinding}
          onOpen={setSelectedFinding}
        />
      )}

      <FindingDetailSheet
        finding={selectedFinding}
        open={selectedFinding !== null}
        onOpenChange={(o) => !o && setSelectedFinding(null)}
        busy={busy}
        onReview={reviewFinding}
      />
    </div>
  );
}
