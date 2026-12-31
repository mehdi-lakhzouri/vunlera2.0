import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { isMoving } from "./agent-activity";
import { callData, http } from "./http";
import type { BodyOf } from "./models";
import { keys, useApiMutation } from "./query";

export type ReviewInput = BodyOf<"FindingAnalysesController_review_v1">;

const POLL_MS = 2_000;

/** Follows the one that runs until it ends, or asks a person. */
export function useFindingAnalyses(findingId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...keys.findings, "analyses", findingId],
    queryFn: ({ signal }) =>
      callData(() =>
        http.GET("/api/v1/findings/{findingId}/analyses", {
          params: { path: { findingId } },
          signal,
        }),
      ),
    refetchInterval: ({ state }) => state.data?.items.some(isMoving) && POLL_MS,
  });

  // The worker writes the decision of a person in the finding: it changes at the end.
  const moving = query.data?.items.some(isMoving) ?? false;
  React.useEffect(() => {
    if (!moving) return;
    return () => void queryClient.invalidateQueries({ queryKey: keys.findings });
  }, [moving, queryClient]);

  return query;
}

/** A worker does the work: the answer only says that it is asked for. */
export const useStartAnalysis = () =>
  useApiMutation(
    (findingId: string) =>
      callData(() =>
        http.POST("/api/v1/findings/{findingId}/analyses", {
          params: { path: { findingId } },
        }),
      ),
    { invalidates: [keys.findings], success: "Analysis started." },
  );

export const useCancelAnalysis = (findingId: string) =>
  useApiMutation(
    (id: string) =>
      callData(() =>
        http.POST("/api/v1/findings/{findingId}/analyses/{id}/cancel", {
          params: { path: { findingId, id } },
        }),
      ),
    { invalidates: [keys.findings], success: "Stopped." },
  );

export const useReviewAnalysis = (findingId: string) =>
  useApiMutation(
    ({ id, body }: { id: string; body: ReviewInput }) =>
      callData(() =>
        http.POST("/api/v1/findings/{findingId}/analyses/{id}/review", {
          params: { path: { findingId, id } },
          body,
        }),
      ),
    {
      invalidates: [keys.findings],
      success: "Your decision is saved.",
      inlineError: true,
    },
  );

/* Several findings at once. Each one has its own analysis: nothing groups them. */

/** Which ones can start, and why not the others. It starts nothing. */
export const useAnalysisPreview = (findingIds: string[]) =>
  useQuery({
    queryKey: [...keys.findings, "analysis-preview", findingIds],
    queryFn: ({ signal }) =>
      callData(() =>
        http.POST("/api/v1/findings/analyses/preview", { body: { findingIds }, signal }),
      ),
    // The queue and the budget change all the time.
    staleTime: 0,
    gcTime: 0,
  });

export const useStartAnalyses = () =>
  useApiMutation(
    (findingIds: string[]) =>
      callData(() => http.POST("/api/v1/findings/analyses", { body: { findingIds } })),
    { invalidates: [keys.findings] },
  );

export const useStopAnalyses = () =>
  useApiMutation(
    (findingIds: string[]) =>
      callData(() =>
        http.POST("/api/v1/findings/analyses/cancel", { body: { findingIds } }),
      ),
    { invalidates: [keys.findings] },
  );

/** What people decided, with or without a proposal of the agent. Newest first. */
export const useFindingReviews = (findingId: string) =>
  useQuery({
    queryKey: [...keys.findings, "reviews", findingId],
    queryFn: ({ signal }) =>
      callData(() =>
        http.GET("/api/v1/findings/{findingId}/reviews", {
          params: { path: { findingId } },
          signal,
        }),
      ),
  });

/** Without the agent: it may not support the finding, or be stopped. */
export const useDecide = (findingId: string) =>
  useApiMutation(
    (body: ReviewInput) =>
      callData(() =>
        http.POST("/api/v1/findings/{findingId}/reviews", {
          params: { path: { findingId } },
          body,
        }),
      ),
    {
      invalidates: [keys.findings],
      success: "Your decision is saved.",
      inlineError: true,
    },
  );
