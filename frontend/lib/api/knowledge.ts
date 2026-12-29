import { useQuery } from "@tanstack/react-query";

import { callData, http } from "./http";
import { keys, useApiMutation } from "./query";

const POLL_MS = 2_000;

/** ADMIN only. Follows an update until its end. */
export const useKnowledge = () =>
  useQuery({
    queryKey: keys.knowledge,
    queryFn: () => callData(() => http.GET("/api/v1/knowledge")),
    refetchInterval: ({ state }) =>
      (state.data?.running || state.data?.waiting) && POLL_MS,
  });

/** A worker does the work: the answer only says that it is asked for. */
export const useUpdateKnowledge = () =>
  useApiMutation(() => callData(() => http.POST("/api/v1/knowledge/sync")), {
    invalidates: [keys.knowledge],
  });
