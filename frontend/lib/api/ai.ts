import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { isApiError } from "./errors";
import { callData, http } from "./http";
import type { AiProfileName, BodyOf } from "./models";
import { keys, useApiMutation } from "./query";

/*
 * The AI settings live in the Python service. backend-next checks the
 * permission, audits the change and forwards it: the bodies below are the
 * Python service's, documented in Swagger by backend-next.
 */

const ai = {
  status: [...keys.ai, "status"],
  summary: [...keys.ai, "summary"],
  providers: [...keys.ai, "providers"],
  models: [...keys.ai, "models"],
  profiles: [...keys.ai, "profiles"],
  policy: [...keys.ai, "policy"],
  usage: [...keys.ai, "usage"],
} as const;

/** The Python service cannot be reached: every AI query fails the same way. */
export const isAiUnavailable = (error: unknown) =>
  isApiError(error, "AI_SERVICE_UNAVAILABLE");

/** Up when it answers and accepts our credentials. It also gives ZAP's last status. */
export const useAiStatus = (enabled = true) =>
  useQuery({
    queryKey: ai.status,
    queryFn: async () => {
      try {
        const { zap } = await callData(() => http.GET("/api/v1/ai/status"));
        return { up: true, zap };
      } catch (error) {
        if (isAiUnavailable(error)) return { up: false, zap: null };
        throw error;
      }
    },
    enabled,
    staleTime: 0,
  });

/** The read-only view every role may open. */
export const useAiSummary = () =>
  useQuery({
    queryKey: ai.summary,
    queryFn: () => callData(() => http.GET("/api/v1/ai/summary")),
  });

export const useAiProviders = () =>
  useQuery({
    queryKey: ai.providers,
    queryFn: () => callData(() => http.GET("/api/v1/ai/providers")),
  });

export const useAiModels = () =>
  useQuery({
    queryKey: ai.models,
    queryFn: () => callData(() => http.GET("/api/v1/ai/models")),
  });

export const useAiProfiles = () =>
  useQuery({
    queryKey: ai.profiles,
    queryFn: () => callData(() => http.GET("/api/v1/ai/profiles")),
  });

export const useAiPolicy = () =>
  useQuery({
    queryKey: ai.policy,
    queryFn: () => callData(() => http.GET("/api/v1/ai/policy")),
  });

export const useAiUsage = (days: number) =>
  useQuery({
    queryKey: [...ai.usage, days],
    queryFn: ({ signal }) =>
      callData(() =>
        http.GET("/api/v1/ai/usage", {
          params: { query: { days: String(days) } },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });

export type CreateAiProvider = BodyOf<"AiSettingsController_createProvider_v1">;
export type OllamaAddress = BodyOf<"AiSettingsController_discoverOllama_v1">;
export type CreateOllama = BodyOf<"AiSettingsController_createOllama_v1">;
export type UpdateAiProvider = BodyOf<"AiSettingsController_updateProvider_v1">;
export type CreateAiModel = BodyOf<"AiSettingsController_createModel_v1">;
export type UpdateAiModel = BodyOf<"AiSettingsController_updateModel_v1">;
export type PutAiProfile = BodyOf<"AiSettingsController_updateProfile_v1">;
export type UpdateAiPolicy = BodyOf<"AiSettingsController_updatePolicy_v1">;

export const useDiscoverOllama = () =>
  useApiMutation(
    (body: OllamaAddress) =>
      callData(() => http.POST("/api/v1/ai/ollama/discover", { body })),
    { inlineError: true },
  );

export const useCreateOllama = () =>
  useApiMutation(
    (body: CreateOllama) =>
      callData(() => http.POST("/api/v1/ai/ollama", { body })),
    { invalidates: [ai.providers, ai.models], inlineError: true },
  );

export const useCreateAiProvider = () =>
  useApiMutation(
    (body: CreateAiProvider) =>
      callData(() => http.POST("/api/v1/ai/providers", { body })),
    {
      invalidates: [ai.providers],
      success: "Provider added.",
      inlineError: true,
    },
  );

export const useUpdateAiProvider = () =>
  useApiMutation(
    ({ id, body }: { id: string; body: UpdateAiProvider }) =>
      callData(() =>
        http.PATCH("/api/v1/ai/providers/{id}", {
          params: { path: { id } },
          body,
        }),
      ),
    { invalidates: [ai.providers], inlineError: true },
  );

/** From a switch or a menu: the result is a toast, not a form. */
export const useSetAiProviderEnabled = () =>
  useApiMutation(
    ({ id, enabled }: { id: string; enabled: boolean }) =>
      callData(() =>
        http.PATCH("/api/v1/ai/providers/{id}", {
          params: { path: { id } },
          body: { enabled },
        }),
      ),
    { invalidates: [ai.providers], success: "Provider updated." },
  );

/** A real request: it takes up to 15 seconds and counts in the budget. */
export const useTestAiProvider = () =>
  useApiMutation(
    ({ id, modelId }: { id: string; modelId: string }) =>
      callData(() =>
        http.POST("/api/v1/ai/providers/{id}/test", {
          params: { path: { id } },
          body: { modelId },
        }),
      ),
    { invalidates: [ai.providers, ai.usage], inlineError: true },
  );

export const useCreateAiModel = () =>
  useApiMutation(
    (body: CreateAiModel) =>
      callData(() => http.POST("/api/v1/ai/models", { body })),
    { invalidates: [ai.models], success: "Model added.", inlineError: true },
  );

export const useUpdateAiModel = () =>
  useApiMutation(
    ({ id, body }: { id: string; body: UpdateAiModel }) =>
      callData(() =>
        http.PATCH("/api/v1/ai/models/{id}", {
          params: { path: { id } },
          body,
        }),
      ),
    { invalidates: [ai.models], inlineError: true },
  );

export const useSetAiModelEnabled = () =>
  useApiMutation(
    ({ id, enabled }: { id: string; enabled: boolean }) =>
      callData(() =>
        http.PATCH("/api/v1/ai/models/{id}", {
          params: { path: { id } },
          body: { enabled },
        }),
      ),
    { invalidates: [ai.models], success: "Model updated." },
  );

export const useDeleteAiModel = () =>
  useApiMutation(
    (id: string) =>
      callData(() =>
        http.DELETE("/api/v1/ai/models/{id}", { params: { path: { id } } }),
      ),
    { invalidates: [ai.models], success: "Model deleted." },
  );

export const usePutAiProfile = () =>
  useApiMutation(
    ({ name, body }: { name: AiProfileName; body: PutAiProfile }) =>
      callData(() =>
        http.PUT("/api/v1/ai/profiles/{name}", {
          params: { path: { name } },
          body,
        }),
      ),
    {
      invalidates: [ai.profiles],
      success: "Profile saved.",
      inlineError: true,
    },
  );

export const useUpdateAiPolicy = () =>
  useApiMutation(
    (body: UpdateAiPolicy) =>
      callData(() => http.PATCH("/api/v1/ai/policy", { body })),
    { invalidates: [ai.policy], inlineError: true },
  );

/** The switch that stops, or allows again, every LLM call. */
export const useSetAiEnabled = () =>
  useApiMutation(
    (enabled: boolean) =>
      callData(() => http.PATCH("/api/v1/ai/policy", { body: { enabled } })),
    { invalidates: [ai.policy] },
  );
