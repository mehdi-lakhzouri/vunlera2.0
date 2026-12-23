import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { BodyOf, ProjectRole, QueryOf } from "./models";
import { keys, useApiMutation, useBulkMutation } from "./query";

export type ProjectFilters = QueryOf<"ProjectsController_list_v1">;
export type MemberFilters = QueryOf<"ProjectsController_listMembers_v1">;

export const useProjects = (query: ProjectFilters, enabled = true) =>
  useQuery({
    queryKey: [...keys.projects, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/projects", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    enabled,
  });

const byId = (id: string) => ({ params: { path: { id } } });

export const useProject = (id: string, enabled = true) =>
  useQuery({
    queryKey: [...keys.projects, "detail", id],
    queryFn: () => callData(() => http.GET("/api/v1/projects/{id}", byId(id))),
    enabled,
  });

export const useProjectMembers = (id: string, query: MemberFilters = {}) =>
  useQuery({
    queryKey: [...keys.projects, "members", id, query],
    queryFn: ({ signal }) =>
      call(() =>
        http.GET("/api/v1/projects/{id}/members", {
          params: { path: { id }, query },
          signal,
        }),
      ),
    placeholderData: keepPreviousData,
  });

/** The approval of a scope depends on the project's authorisation. */
const onProjects = (success: string) => ({
  invalidates: [keys.projects, keys.targets],
  success,
});

export const useCreateProject = () =>
  useApiMutation(
    (body: BodyOf<"ProjectsController_create_v1">) =>
      callData(() => http.POST("/api/v1/projects", { body })),
    { ...onProjects("Project created."), inlineError: true },
  );

export const useUpdateProject = () =>
  useApiMutation(
    ({
      id,
      body,
    }: {
      id: string;
      body: BodyOf<"ProjectsController_update_v1">;
    }) =>
      callData(() => http.PATCH("/api/v1/projects/{id}", { ...byId(id), body })),
    { ...onProjects("Project updated."), inlineError: true },
  );

export const useTransferProject = () =>
  useApiMutation(
    ({ id, ownerId }: { id: string; ownerId: string }) =>
      callData(() =>
        http.PUT("/api/v1/projects/{id}/owner", {
          ...byId(id),
          body: { ownerId },
        }),
      ),
    { ...onProjects("Ownership transferred."), inlineError: true },
  );

const archiveProject = (id: string) =>
  callData(() => http.POST("/api/v1/projects/{id}/archive", byId(id)));

export const useArchiveProject = () =>
  useApiMutation(archiveProject, onProjects("Project archived."));

export const useArchiveProjects = () =>
  useBulkMutation(archiveProject, {
    invalidates: [keys.projects],
    done: (count) => `${count} archived.`,
  });

export const useUnarchiveProject = () =>
  useApiMutation(
    (id: string) =>
      callData(() => http.POST("/api/v1/projects/{id}/unarchive", byId(id))),
    onProjects("Project active again."),
  );

const deleteProject = (id: string) =>
  callData(() => http.DELETE("/api/v1/projects/{id}", byId(id)));

export const useDeleteProject = () =>
  useApiMutation(deleteProject, onProjects("Project deleted."));

export const useDeleteProjects = () =>
  useBulkMutation(deleteProject, {
    invalidates: [keys.projects],
    done: (count) => `${count} deleted.`,
  });

export const useRestoreProject = () =>
  useApiMutation(
    (id: string) =>
      callData(() => http.POST("/api/v1/projects/{id}/restore", byId(id))),
    onProjects("Project restored."),
  );

export const useDeleteProjectPermanently = () =>
  useApiMutation(
    (id: string) =>
      callData(() => http.DELETE("/api/v1/projects/{id}/permanent", byId(id))),
    onProjects("Project permanently deleted."),
  );

export const useAddMembers = () =>
  useApiMutation(
    ({
      id,
      members,
    }: { id: string } & BodyOf<"ProjectsController_addMembers_v1">) =>
      callData(() =>
        http.POST("/api/v1/projects/{id}/members", {
          ...byId(id),
          body: { members },
        }),
      ),
    { ...onProjects("Members added."), inlineError: true },
  );

export const useChangeMemberRole = () =>
  useApiMutation(
    ({ role, ...path }: { id: string; userId: string; role: ProjectRole }) =>
      callData(() =>
        http.PATCH("/api/v1/projects/{id}/members/{userId}", {
          params: { path },
          body: { role },
        }),
      ),
    onProjects("Project role changed."),
  );

export const useRemoveMember = () =>
  useApiMutation(
    (path: { id: string; userId: string }) =>
      callData(() =>
        http.DELETE("/api/v1/projects/{id}/members/{userId}", {
          params: { path },
        }),
      ),
    onProjects("Member removed."),
  );
