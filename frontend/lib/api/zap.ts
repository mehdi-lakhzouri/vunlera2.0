import { useQuery } from "@tanstack/react-query";

import { callData, http } from "./http";
import type { BodyOf } from "./models";
import { keys, scanReadiness, useApiMutation } from "./query";

/*
 * ZAP is configured and called by the Python service. backend-next checks the
 * permission, audits the change and forwards it. The API key only goes in.
 */

const zap = {
  summary: [...keys.zap, "summary"],
  settings: [...keys.zap, "settings"],
  status: [...keys.zap, "status"],
  capabilities: [...keys.zap, "capabilities"],
  addOns: [...keys.zap, "add-ons"],
} as const;

/** What every role may know: no address, key or error. */
export const useZapSummary = () =>
  useQuery({
    queryKey: zap.summary,
    queryFn: () => callData(() => http.GET("/api/v1/zap/summary")),
  });

export const useZapSettings = () =>
  useQuery({
    queryKey: zap.settings,
    queryFn: () => callData(() => http.GET("/api/v1/zap/settings")),
  });

/** What the last check found. Reading it does not call ZAP. */
export const useZapStatus = () =>
  useQuery({
    queryKey: zap.status,
    queryFn: () => callData(() => http.GET("/api/v1/zap/status")),
  });

/** Only for administrators, as what is above: `useZapSummary` is for everyone. */
export const useZapCapabilities = (enabled = true) =>
  useQuery({
    queryKey: zap.capabilities,
    queryFn: () => callData(() => http.GET("/api/v1/zap/capabilities")),
    enabled,
  });

export const useZapAddOns = (enabled = true) =>
  useQuery({
    queryKey: zap.addOns,
    queryFn: () => callData(() => http.GET("/api/v1/zap/add-ons")),
    enabled,
  });

/** The status of ZAP is also in the AI engine's, on System Health. */
const onZap = { invalidates: [keys.zap, keys.ai, ...scanReadiness] };

export const useSaveZapSettings = () =>
  useApiMutation(
    (body: BodyOf<"ZapController_putSettings_v1">) =>
      callData(() => http.PUT("/api/v1/zap/settings", { body })),
    { ...onZap, success: "Connection saved.", inlineError: true },
  );

export const useReplaceZapKey = () =>
  useApiMutation(
    (apiKey: string) =>
      callData(() => http.PUT("/api/v1/zap/settings/api-key", { body: { apiKey } })),
    { ...onZap, success: "Key replaced.", inlineError: true },
  );

export const useSetZapEnabled = () =>
  useApiMutation(
    (enabled: boolean) =>
      enabled
        ? callData(() => http.POST("/api/v1/zap/enable"))
        : callData(() => http.POST("/api/v1/zap/disable")),
    onZap,
  );

/** Calls ZAP, for up to 20 seconds. A failed connection is an answer, not an error. */
export const useCheckZap = () =>
  useApiMutation(() => callData(() => http.POST("/api/v1/zap/check")), onZap);

export const useRefreshZapAddOns = () =>
  useApiMutation(
    () => callData(() => http.POST("/api/v1/zap/add-ons/refresh")),
    onZap,
  );
