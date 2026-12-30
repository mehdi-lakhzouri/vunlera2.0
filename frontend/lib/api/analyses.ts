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
export const useStartAnalysis = (findingId: string) =>
  useApiMutation(
    () =>
      callData(() =>
        http.POST("/api/v1/findings/{findingId}/analyses", {
          params: { path: { findingId } },
        }),
      ),
    { invalidates: [[...keys.findings, "analyses", findingId]] },
  );

export const useCancelAnalysis = (findingId: string) =>
  useApiMutation(
    (id: string) =>
      callData(() =>
        http.POST("/api/v1/findings/{findingId}/analyses/{id}/cancel", {
          params: { path: { findingId, id } },
        }),
      ),
    { invalidates: [[...keys.findings, "analyses", findingId]], success: "Stopped." },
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
