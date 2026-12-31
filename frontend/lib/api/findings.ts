import { keepPreviousData, queryOptions, useQueries, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { FindingItem, FindingStats, QueryOf } from "./models";
import { keys } from "./query";

export type FindingQuery = QueryOf<"FindingsController_list_v1">;
export type FindingFilters = QueryOf<"FindingsController_stats_v1">;
type OccurrenceQuery = QueryOf<"FindingsController_occurrences_v1">;
type EvidenceQuery = QueryOf<"FindingsController_evidence_v1">;

const POLL_MS = 5_000;
const isAnalysed = ({ analysisState }: FindingItem) =>
  analysisState === "IN_PROGRESS";

/* To read only: the scans and the imports write the findings. */

export const useFindings = (query: FindingQuery) =>
  useQuery({
    queryKey: [...keys.findings, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/findings", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => state.data?.data.some(isAnalysed) && POLL_MS,
  });

/** Those whose analyses were asked for together, until the last one ends. */
export const useAnalysedFindings = (ids: string[]) =>
  useQuery({
    queryKey: [...keys.findings, "analysed", ids],
    queryFn: ({ signal }) =>
      callData(() =>
        http.GET("/api/v1/findings", {
          params: { query: { ids, limit: ids.length } },
          signal,
        }),
      ),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => state.data?.some(isAnalysed) && POLL_MS,
  });

const statsQuery = (query: FindingFilters) =>
  queryOptions({
    queryKey: [...keys.findings, "stats", query],
    queryFn: ({ signal }) =>
      callData(() =>
        http.GET("/api/v1/findings/stats", { params: { query }, signal }),
      ),
  });

export const useFindingStats = (query: FindingFilters) =>
  useQuery({ ...statsQuery(query), placeholderData: keepPreviousData });

export type MonthOfFindings = FindingStats & { start: Date };

/** What was seen for the first time in each of the last months, this one included. */
export function useFindingTrend(count: number) {
  const now = new Date();
  const startOf = (ago: number) =>
    new Date(now.getFullYear(), now.getMonth() - ago);
  const starts = Array.from({ length: count }, (_, index) =>
    startOf(count - 1 - index),
  );
  const queries = useQueries({
    queries: starts.map((start, index) =>
      statsQuery({
        firstSeenFrom: start.toISOString(),
        // Both ends are included.
        firstSeenTo: new Date(
          startOf(count - 2 - index).getTime() - 1,
        ).toISOString(),
      }),
    ),
  });
  const months = queries.flatMap(({ data }, index) =>
    data ? [{ ...data, start: starts[index] }] : [],
  );
  return {
    /** Undefined until all of them are there: a part would look like a drop. */
    months: months.length === count ? months : undefined,
    error: queries.find(({ error, data }) => error && !data)?.error,
    refetch: () => queries.forEach(({ refetch }) => void refetch()),
  };
}

const at = (id: string) => ({ path: { id } });

export const useFinding = (id: string) =>
  useQuery({
    queryKey: [...keys.findings, "detail", id],
    queryFn: () =>
      callData(() => http.GET("/api/v1/findings/{id}", { params: at(id) })),
  });

export const useFindingOccurrences = (id: string, query: OccurrenceQuery) =>
  useQuery({
    queryKey: [...keys.findings, "occurrences", id, query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET("/api/v1/findings/{id}/occurrences", {
          params: { ...at(id), query },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });

/** Extracts of public documents about its weakness. They only change with an update. */
export const useFindingGuidance = (id: string) =>
  useQuery({
    queryKey: [...keys.findings, "guidance", id],
    queryFn: ({ signal }) =>
      callData(() =>
        http.GET("/api/v1/findings/{id}/guidance", { params: at(id), signal }),
      ),
  });

/** The most complete first. */
export const useFindingEvidence = (id: string, query: EvidenceQuery) =>
  useQuery({
    queryKey: [...keys.findings, "evidence", id, query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET("/api/v1/findings/{id}/evidence", {
          params: { ...at(id), query },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });
