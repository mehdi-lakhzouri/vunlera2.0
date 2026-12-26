import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, everyPage, http } from "./http";
import type { QueryOf } from "./models";
import { keys, scanReadiness, useApiMutation } from "./query";
import { zapPolicies } from "./zap-policies";

export type ZapRuleFilters = QueryOf<"ZapRulesController_list_v1">;

/** Under `keys.zap`: another ZAP is another catalog. */
const rules = [...keys.zap, "rules"] as const;

export const useZapRules = (query: ZapRuleFilters, enabled = true) =>
  useQuery({
    queryKey: [...rules, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/zap/rules", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    enabled,
  });

/** The whole catalog, or all that match: a board has no pages. */
export const useAllZapRules = (filters: Omit<ZapRuleFilters, "page" | "limit">) =>
  useQuery({
    queryKey: [...rules, "all", filters],
    queryFn: ({ signal }) =>
      everyPage((page) =>
        call(() =>
          http.GET("/api/v1/zap/rules", {
            params: { query: { ...filters, page, limit: 100 } },
            signal,
          }),
        ),
      ),
    placeholderData: keepPreviousData,
  });

export const useZapRule = (id: string, enabled = true) =>
  useQuery({
    queryKey: [...rules, "detail", id],
    queryFn: () =>
      callData(() => http.GET("/api/v1/zap/rules/{id}", { params: { path: { id } } })),
    enabled,
  });

export const useZapRuleStats = () =>
  useQuery({
    queryKey: [...rules, "stats"],
    queryFn: () => callData(() => http.GET("/api/v1/zap/rules/stats")),
  });

export const useZapRulesSync = () =>
  useQuery({
    queryKey: [...rules, "sync-status"],
    queryFn: () => callData(() => http.GET("/api/v1/zap/rules/sync-status")),
  });

/**
 * Takes up to 25 seconds. A failed synchronization is an answer, not an error.
 * The status of a policy depends on the rules.
 */
export const useSyncZapRules = () =>
  useApiMutation(() => callData(() => http.POST("/api/v1/zap/rules/sync")), {
    invalidates: [rules, zapPolicies, ...scanReadiness],
  });
