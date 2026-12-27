import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { QueryOf } from "./models";
import { keys } from "./query";

export type FindingQuery = QueryOf<"FindingsController_list_v1">;
export type FindingFilters = QueryOf<"FindingsController_stats_v1">;
type OccurrenceQuery = QueryOf<"FindingsController_occurrences_v1">;
type EvidenceQuery = QueryOf<"FindingsController_evidence_v1">;

/* To read only: the scans and the imports write the findings. */

export const useFindings = (query: FindingQuery) =>
  useQuery({
    queryKey: [...keys.findings, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/findings", { params: { query }, signal })),
    placeholderData: keepPreviousData,
  });

export const useFindingStats = (query: FindingFilters) =>
  useQuery({
    queryKey: [...keys.findings, "stats", query],
    queryFn: ({ signal }) =>
      callData(() =>
        http.GET("/api/v1/findings/stats", { params: { query }, signal }),
      ),
    placeholderData: keepPreviousData,
  });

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
