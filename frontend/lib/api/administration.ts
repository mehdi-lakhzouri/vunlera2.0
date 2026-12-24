import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { isApiError } from "./errors";
import { call, callData, http } from "./http";
import type { BodyOf, GlobalRole, QueryOf } from "./models";
import { keys, useApiMutation } from "./query";

export const useSecurityPolicies = () =>
  useQuery({
    queryKey: keys.policies,
    queryFn: () => callData(() => http.GET("/api/v1/security-policies")),
  });

/** `inlineError`: a form shows the refusal itself. */
export const useUpdateSecurityPolicy = ({ inlineError = true } = {}) =>
  useApiMutation(
    ({
      role,
      body,
    }: {
      role: GlobalRole;
      body: BodyOf<"SecurityPoliciesController_update_v1">;
    }) =>
      callData(() =>
        http.PATCH("/api/v1/security-policies/{role}", {
          params: { path: { role } },
          body,
        }),
      ),
    {
      invalidates: [keys.policies, keys.security],
      success: "Policy saved.",
      inlineError,
    },
  );

export type AuditLogFilters = QueryOf<"AuditController_list_v1">;

export const useAuditLogs = (query: AuditLogFilters, enabled = true) =>
  useQuery({
    queryKey: [...keys.auditLogs, query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/audit-logs", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    enabled,
  });

export type Dependency = "database" | "redis";

/** The API is up, since it answered. What it depends on may not be. */
export interface SystemHealth {
  dependencies: Record<Dependency, { status: "up" | "down" }>;
  /** Round trip from this browser. */
  responseMs: number;
}

export const useSystemHealth = () =>
  useQuery({
    queryKey: keys.health,
    queryFn: async (): Promise<SystemHealth> => {
      const startedAt = performance.now();
      const answer = (dependencies: unknown) => ({
        dependencies: dependencies as SystemHealth["dependencies"],
        responseMs: Math.round(performance.now() - startedAt),
      });
      try {
        // A probe for load balancers: its answer is not in the schema.
        const { details } = (await callData(() =>
          http.GET("/health/ready"),
        )) as unknown as { details: unknown };
        return answer(details);
      } catch (error) {
        // 503: the report is in the error.
        if (isApiError(error) && error.status === 503 && error.extra.details) {
          return answer(error.extra.details);
        }
        throw error;
      }
    },
    staleTime: 0,
  });
