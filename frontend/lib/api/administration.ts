import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { BodyOf, GlobalRole, QueryOf } from "./models";
import { keys, useApiMutation } from "./query";

export const useSecurityPolicies = () =>
  useQuery({
    queryKey: keys.policies,
    queryFn: () => callData(() => http.GET("/api/v1/security-policies")),
  });

export const useUpdateSecurityPolicy = () =>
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
      inlineError: true,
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
