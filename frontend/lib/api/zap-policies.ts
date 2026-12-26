import {
  keepPreviousData,
  queryOptions,
  useQueries,
  useQuery,
} from "@tanstack/react-query";

import { call, callData, everyPage, http } from "./http";
import type { QueryOf } from "./models";
import { keys, scanReadiness, useApiMutation } from "./query";

/** Under `keys.zap`: another ZAP is another catalog. */
export const zapPolicies = [...keys.zap, "policies"] as const;

export const useZapPolicies = (
  query: QueryOf<"ZapPoliciesController_list_v1">,
  enabled = true,
) =>
  useQuery({
    queryKey: [...zapPolicies, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/zap/policies", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    enabled,
  });

export const useZapPolicyStats = () =>
  useQuery({
    queryKey: [...zapPolicies, "stats"],
    queryFn: () => callData(() => http.GET("/api/v1/zap/policies/stats")),
  });

export const useZapPoliciesSync = () =>
  useQuery({
    queryKey: [...zapPolicies, "sync-status"],
    queryFn: () => callData(() => http.GET("/api/v1/zap/policies/sync-status")),
  });

export const useZapPolicy = (id: string, enabled = true) =>
  useQuery({
    queryKey: [...zapPolicies, "detail", id],
    queryFn: () =>
      callData(() =>
        http.GET("/api/v1/zap/policies/{id}", { params: { path: { id } } }),
      ),
    enabled,
  });

export const useZapPolicyRules = (
  id: string,
  query: QueryOf<"ZapPoliciesController_rules_v1">,
) =>
  useQuery({
    queryKey: [...zapPolicies, "rules", id, query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET("/api/v1/zap/policies/{id}/rules", {
          params: { path: { id }, query },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });

/** Only a synchronization changes it, and that one refreshes everything. */
const ruleSet = (id: string) =>
  queryOptions({
    queryKey: [...zapPolicies, "rule-set", id],
    queryFn: ({ signal }) =>
      everyPage((page) =>
        call(() =>
          http.GET("/api/v1/zap/policies/{id}/rules", {
            params: { path: { id }, query: { page, limit: 100 } },
            signal,
          }),
        ),
      ),
    staleTime: 10 * 60_000,
  });

/** How a policy sets every rule, at once: to draw it, or to compare it. */
export const useZapPolicyRuleSets = (ids: string[]) =>
  useQueries({ queries: ids.map(ruleSet) });

export const useZapPolicyCompatibility = (id: string) =>
  useQuery({
    queryKey: [...zapPolicies, "compatibility", id],
    queryFn: () =>
      callData(() =>
        http.GET("/api/v1/zap/policies/{id}/compatibility", {
          params: { path: { id } },
        }),
      ),
  });

/** Takes up to 25 seconds. A failed synchronization is an answer, not an error. */
export const useSyncZapPolicies = () =>
  useApiMutation(() => callData(() => http.POST("/api/v1/zap/policies/sync")), {
    invalidates: [zapPolicies, ...scanReadiness],
  });
