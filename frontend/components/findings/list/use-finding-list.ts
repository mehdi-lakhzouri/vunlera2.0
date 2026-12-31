import { useListState, type Sort } from "@/components/data-table/use-list-state";
import {
  ANALYSIS_STATE_VALUES,
  CONFIDENCES,
  EVIDENCE_VALUES,
  SEVERITIES,
  TRACKING_VALUES,
  VERDICT_VALUES,
} from "@/components/findings/finding-meta";
import { useAddressed, useKeepAddress } from "@/hooks/use-address";
import { useDebounced } from "@/hooks/use-debounced";
import type { FindingFilters, FindingQuery } from "@/lib/api/findings";
import type {
  AnalysisState,
  EvidenceAvailability,
  FindingTracking,
  FindingVerdict,
  ScanAlertConfidence,
  ZapRisk,
} from "@/lib/api/models";
import { FINDINGS_PAGE } from "@/lib/navigation";

export type FindingListFilters = {
  project: string | undefined;
  target: string | undefined;
  scan: string | undefined;
  severity: ZapRisk | undefined;
  confidence: ScanAlertConfidence | undefined;
  /** Digits, as typed. */
  cwe: string | undefined;
  tracking: FindingTracking | undefined;
  evidence: EvidenceAvailability | undefined;
  /** Of the AI. */
  verdict: FindingVerdict | undefined;
  analysis: AnalysisState | undefined;
};
export type FindingSort = NonNullable<FindingQuery["sortBy"]>;

export const SORTABLE: FindingSort[] = [
  "title",
  "severity",
  "lastSeenAt",
];
const ORDERS = ["asc", "desc"] as const;
/** The most serious first. */
const FIRST: Sort<FindingSort> = { by: "severity", order: "desc" };

/** The list and its filters, which the address keeps. */
export function useFindingList() {
  const asked = useAddressed();
  // Each is only reached through the one before.
  const project = asked.text("project");
  const target = project && asked.text("target");
  const list = useListState<FindingListFilters, FindingSort>({
    limit: 25,
    page: Math.max(1, Math.trunc(Number(asked.text("page"))) || 1),
    search: asked.text("search"),
    sort: {
      by: asked.oneOf("sort", SORTABLE) ?? FIRST.by,
      order: asked.oneOf("order", ORDERS) ?? FIRST.order,
    },
    filters: {
      project,
      target,
      scan: target && asked.text("scan"),
      severity: asked.oneOf("severity", SEVERITIES),
      confidence: asked.oneOf("confidence", CONFIDENCES),
      cwe: digits(asked.text("cwe")),
      tracking: asked.oneOf("tracking", TRACKING_VALUES),
      evidence: asked.oneOf("evidence", EVIDENCE_VALUES),
      verdict: asked.oneOf("verdict", VERDICT_VALUES),
      analysis: asked.oneOf("analysis", ANALYSIS_STATE_VALUES),
    },
  });

  const { page, limit, search, cwe, ...filters } = list.params;
  const sort = list.sort ?? FIRST;
  const settledCwe = useDebounced(cwe);
  const query: FindingFilters = {
    search,
    projectId: filters.project,
    targetId: filters.target,
    scanId: filters.scan,
    severity: filters.severity && [filters.severity],
    confidence: filters.confidence && [filters.confidence],
    cweId: Number(settledCwe) || undefined,
    tracking: filters.tracking,
    evidence: filters.evidence,
    aiVerdict: filters.verdict,
    analysisState: filters.analysis,
  };

  return {
    list,
    query: { ...query, page, limit, sortBy: sort.by, sortOrder: sort.order },
    /** Without those that the figures set: they would only count themselves. */
    statsQuery: { ...query, severity: undefined, tracking: undefined },
    address: {
      search,
      ...filters,
      cwe,
      sort: sort.by === FIRST.by ? undefined : sort.by,
      order: sort.order === FIRST.order ? undefined : sort.order,
      page: page > 1 ? String(page) : undefined,
    },
  };
}

export const useKeepFindingList = (address: Record<string, string | undefined>) =>
  useKeepAddress(FINDINGS_PAGE, undefined, address);

/** A CWE has at most five. */
export const digits = (text: string | undefined) =>
  text?.replace(/\D/g, "").slice(0, 5) || undefined;
