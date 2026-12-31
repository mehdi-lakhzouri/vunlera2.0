import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { AgentRunStatus, QueryOf } from "./models";
import { keys } from "./query";

type ActivityQuery = QueryOf<"AgentActivityController_list_v1">;

const POLL_MS = 5_000;
const MOVING: ReadonlySet<AgentRunStatus> = new Set(["QUEUED", "RUNNING"]);

/** A worker has something to do. One that waits for a person does not change alone. */
export const isMoving = ({ status }: { status: AgentRunStatus }) => MOVING.has(status);

/* ADMIN only, and to read only. */

export const useAgentActivity = (query: ActivityQuery) =>
  useQuery({
    queryKey: [...keys.agentActivity, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/agent-activity", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) =>
      state.data?.data.some(isMoving) && POLL_MS,
  });

export const useAgentRun = (id: string) =>
  useQuery({
    queryKey: [...keys.agentActivity, "run", id],
    queryFn: ({ signal }) =>
      callData(() =>
        http.GET("/api/v1/agent-activity/{id}", { params: { path: { id } }, signal }),
      ),
    refetchInterval: ({ state }) =>
      !!state.data && isMoving(state.data.activity) && POLL_MS,
  });

export const useAgentTracing = () =>
  useQuery({
    queryKey: [...keys.agentActivity, "tracing"],
    queryFn: () => callData(() => http.GET("/api/v1/agent-activity/tracing")),
  });
