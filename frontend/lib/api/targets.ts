import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { BodyOf, QueryOf } from "./models";
import { keys, useApiMutation, useBulkMutation } from "./query";

export type TargetFilters = QueryOf<"TargetsController_list_v1">;

/** A target is only reached through its project. */
interface TargetPath {
  projectId: string;
  id: string;
}

const at = ({ projectId, id }: TargetPath) => ({
  params: { path: { projectId, id } },
});

export const useTargets = (
  projectId: string,
  query: TargetFilters,
  enabled = true,
) =>
  useQuery({
    enabled,
    queryKey: [...keys.targets, "list", projectId, query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET("/api/v1/projects/{projectId}/targets", {
          params: { path: { projectId }, query },
          signal,
        }),
      ),
    // Not from one project to another.
    placeholderData: (previous, previousQuery) =>
      previousQuery?.queryKey[2] === projectId
        ? keepPreviousData(previous)
        : undefined,
  });

export const useProjectTarget = (path: TargetPath, enabled = true) =>
  useQuery({
    enabled,
    queryKey: [...keys.targets, "detail", path.projectId, path.id],
    queryFn: () =>
      callData(() =>
        http.GET("/api/v1/projects/{projectId}/targets/{id}", at(path)),
      ),
  });

const onTargets = (success: string) => ({
  invalidates: [keys.targets],
  success,
});

export const useCreateTarget = () =>
  useApiMutation(
    ({
      projectId,
      body,
    }: {
      projectId: string;
      body: BodyOf<"TargetsController_create_v1">;
    }) =>
      callData(() =>
        http.POST("/api/v1/projects/{projectId}/targets", {
          params: { path: { projectId } },
          body,
        }),
      ),
    { ...onTargets("Target created."), inlineError: true },
  );

export const useUpdateTarget = () =>
  useApiMutation(
    ({
      body,
      ...path
    }: TargetPath & { body: BodyOf<"TargetsController_update_v1"> }) =>
      callData(() =>
        http.PATCH("/api/v1/projects/{projectId}/targets/{id}", {
          ...at(path),
          body,
        }),
      ),
    { ...onTargets("Target updated."), inlineError: true },
  );

export const useApproveScope = () =>
  useApiMutation(
    ({ scopeRevision, ...path }: TargetPath & { scopeRevision: number }) =>
      callData(() =>
        http.POST("/api/v1/projects/{projectId}/targets/{id}/scope/approve", {
          ...at(path),
          body: { scopeRevision },
        }),
      ),
    { ...onTargets("Scope approved."), inlineError: true },
  );

const archiveTarget = (path: TargetPath) =>
  callData(() =>
    http.POST("/api/v1/projects/{projectId}/targets/{id}/archive", at(path)),
  );

export const useArchiveTarget = () =>
  useApiMutation(archiveTarget, onTargets("Target archived."));

export const useArchiveTargets = () =>
  useBulkMutation(archiveTarget, {
    invalidates: [keys.targets],
    done: (count) => `${count} archived.`,
  });

export const useUnarchiveTarget = () =>
  useApiMutation(
    (path: TargetPath) =>
      callData(() =>
        http.POST(
          "/api/v1/projects/{projectId}/targets/{id}/unarchive",
          at(path),
        ),
      ),
    onTargets("Target active again."),
  );

const deleteTarget = (path: TargetPath) =>
  callData(() =>
    http.DELETE("/api/v1/projects/{projectId}/targets/{id}", at(path)),
  );

// Not the target itself: its page is still open, and would find nothing.
const lists = [[...keys.targets, "list"]];

export const useDeleteTarget = () =>
  useApiMutation(deleteTarget, {
    invalidates: lists,
    success: "Target deleted.",
  });

export const useDeleteTargets = () =>
  useBulkMutation(deleteTarget, {
    invalidates: lists,
    done: (count) => `${count} deleted.`,
  });

const restoreTarget = (path: TargetPath) =>
  callData(() =>
    http.POST("/api/v1/projects/{projectId}/targets/{id}/restore", at(path)),
  );

export const useRestoreTarget = () =>
  useApiMutation(restoreTarget, onTargets("Target restored."));

export const useRestoreTargets = () =>
  useBulkMutation(restoreTarget, {
    invalidates: [keys.targets],
    done: (count) => `${count} restored.`,
  });

export const useDeleteTargetPermanently = () =>
  useApiMutation(
    (path: TargetPath) =>
      callData(() =>
        http.DELETE(
          "/api/v1/projects/{projectId}/targets/{id}/permanent",
          at(path),
        ),
      ),
    onTargets("Target permanently deleted."),
  );
