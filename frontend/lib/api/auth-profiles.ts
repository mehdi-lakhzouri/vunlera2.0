import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { AuthCredentials, AuthTest, BodyOf, QueryOf } from "./models";
import { keys, useApiMutation } from "./query";

export type AuthProfileFilters = QueryOf<"AuthProfilesController_list_v1">;

/** Profiles belong to a target, which is only reached through its project. */
export interface TargetPlace {
  projectId: string;
  targetId: string;
}
interface ProfilePath extends TargetPlace {
  id: string;
}

const PROFILES =
  "/api/v1/projects/{projectId}/targets/{targetId}/auth-profiles" as const;
const PROFILE = `${PROFILES}/{id}` as const;

const inTarget = ({ projectId, targetId }: TargetPlace) => ({
  path: { projectId, targetId },
});
/** A whole profile can be given: only its address goes in the path. */
const at = ({ projectId, targetId, id }: ProfilePath) => ({
  params: { path: { projectId, targetId, id } },
});

const POLL_MS = 2_000;

export const isActive = (
  test: Pick<AuthTest, "status"> | null | undefined,
): boolean => test?.status === "QUEUED" || test?.status === "RUNNING";

export const useAuthProfiles = (
  place: TargetPlace,
  query: AuthProfileFilters,
  enabled = true,
) =>
  useQuery({
    queryKey: [...keys.authProfiles, "list", place.targetId, query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET(PROFILES, { params: { ...inTarget(place), query }, signal }),
      ),
    placeholderData: keepPreviousData,
    enabled,
    refetchInterval: ({ state }) =>
      state.data?.data.some(({ lastTest }) => isActive(lastTest)) && POLL_MS,
  });

export const useAuthProfile = (path: ProfilePath, enabled: boolean) =>
  useQuery({
    queryKey: [...keys.authProfiles, "detail", path.id],
    queryFn: () => callData(() => http.GET(PROFILE, at(path))),
    enabled,
    refetchInterval: ({ state }) => isActive(state.data?.lastTest) && POLL_MS,
  });

/** What can be tested now, and what prevents the rest. */
export const useAuthCapabilities = (place: TargetPlace) =>
  useQuery({
    queryKey: [...keys.authProfiles, "capabilities", place.targetId],
    queryFn: () =>
      callData(() =>
        http.GET(`${PROFILES}/capabilities`, { params: inTarget(place) }),
      ),
  });

/** `latest` is in the key: a test that ends refreshes the history. */
export const useAuthTests = (
  path: ProfilePath,
  latest: Pick<AuthTest, "id" | "status"> | null,
  limit: number,
) =>
  useQuery({
    queryKey: [
      ...keys.authProfiles,
      "tests",
      path.id,
      latest?.id,
      latest?.status,
      limit,
    ],
    queryFn: () =>
      call(() =>
        http.GET(`${PROFILE}/tests`, {
          params: { ...at(path).params, query: { limit } },
        }),
      ),
    placeholderData: keepPreviousData,
  });

export const useAuthScript = (path: ProfilePath, hash: string) =>
  useQuery({
    queryKey: [...keys.authProfiles, "script", path.id, hash],
    queryFn: () => callData(() => http.GET(`${PROFILE}/script`, at(path))),
  });

const onProfiles = (success: string) => ({
  invalidates: [keys.authProfiles],
  success,
});

export const useCreateAuthProfile = () =>
  useApiMutation(
    ({
      place,
      body,
    }: {
      place: TargetPlace;
      body: BodyOf<"AuthProfilesController_create_v1">;
    }) => callData(() => http.POST(PROFILES, { params: inTarget(place), body })),
    { ...onProfiles("Profile created."), inlineError: true },
  );

export const useUpdateAuthProfile = () =>
  useApiMutation(
    ({
      path,
      body,
    }: {
      path: ProfilePath;
      body: BodyOf<"AuthProfilesController_update_v1">;
    }) => callData(() => http.PATCH(PROFILE, { ...at(path), body })),
    { ...onProfiles("Profile updated."), inlineError: true },
  );

export const useReplaceAuthCredentials = () =>
  useApiMutation(
    ({ path, body }: { path: ProfilePath; body: AuthCredentials }) =>
      callData(() => http.PUT(`${PROFILE}/credentials`, { ...at(path), body })),
    { ...onProfiles("Credentials saved."), inlineError: true },
  );

export const useDuplicateAuthProfile = () =>
  useApiMutation(
    ({ path, name }: { path: ProfilePath; name: string }) =>
      callData(() =>
        http.POST(`${PROFILE}/duplicate`, { ...at(path), body: { name } }),
      ),
    {
      ...onProfiles("Profile duplicated, without its credentials."),
      inlineError: true,
    },
  );

export const useEnableAuthProfile = () =>
  useApiMutation(
    (path: ProfilePath) =>
      callData(() => http.POST(`${PROFILE}/enable`, at(path))),
    onProfiles("Profile enabled."),
  );

export const useDisableAuthProfile = () =>
  useApiMutation(
    (path: ProfilePath) =>
      callData(() => http.POST(`${PROFILE}/disable`, at(path))),
    onProfiles("Profile disabled."),
  );

export const useArchiveAuthProfile = () =>
  useApiMutation(
    (path: ProfilePath) =>
      callData(() => http.POST(`${PROFILE}/archive`, at(path))),
    onProfiles("Profile archived."),
  );

export const useUnarchiveAuthProfile = () =>
  useApiMutation(
    (path: ProfilePath) =>
      callData(() => http.POST(`${PROFILE}/unarchive`, at(path))),
    onProfiles("Profile active again."),
  );

export const useDeleteAuthProfile = () =>
  useApiMutation(
    (path: ProfilePath) => callData(() => http.DELETE(PROFILE, at(path))),
    onProfiles("Profile deleted."),
  );

export const useRestoreAuthProfile = () =>
  useApiMutation(
    (path: ProfilePath) =>
      callData(() => http.POST(`${PROFILE}/restore`, at(path))),
    onProfiles("Profile restored."),
  );

export const useApproveAuthScript = () =>
  useApiMutation(
    ({ path, hash }: { path: ProfilePath; hash: string }) =>
      callData(() =>
        http.POST(`${PROFILE}/script/approve`, { ...at(path), body: { hash } }),
      ),
    onProfiles("Script approved."),
  );

export const useRemoveAuthScript = () =>
  useApiMutation(
    (path: ProfilePath) =>
      callData(() => http.DELETE(`${PROFILE}/script`, at(path))),
    onProfiles("Script removed."),
  );

export const useStartAuthTest = () =>
  useApiMutation(
    (path: ProfilePath) =>
      callData(() => http.POST(`${PROFILE}/tests`, at(path))),
    { invalidates: [keys.authProfiles] },
  );

export const useCancelAuthTest = () =>
  useApiMutation(
    ({ testId, ...path }: ProfilePath & { testId: string }) =>
      callData(() =>
        http.POST(`${PROFILE}/tests/{testId}/cancel`, {
          params: { path: { ...at(path).params.path, testId } },
        }),
      ),
    { invalidates: [keys.authProfiles] },
  );
