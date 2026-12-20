import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { BodyOf, GlobalRole, QueryOf } from "./models";
import { keys, useApiMutation, useBulkMutation } from "./query";

export type UserFilters = QueryOf<"UsersController_list_v1">;

export const useUsers = (query: UserFilters, enabled = true) =>
  useQuery({
    queryKey: [...keys.users, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/users", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    enabled,
  });

const byId = (id: string) => ({ params: { path: { id } } });

export const useUser = (id: string, enabled = true) =>
  useQuery({
    queryKey: [...keys.users, "detail", id],
    queryFn: () => callData(() => http.GET("/api/v1/users/{id}", byId(id))),
    enabled,
  });

export const useUserSessions = (userId: string) =>
  useQuery({
    queryKey: [...keys.users, "sessions", userId],
    queryFn: () =>
      callData(() =>
        http.GET("/api/v1/users/{userId}/sessions", {
          params: { path: { userId } },
        }),
      ),
  });

const onUsers = (success: string) => ({ invalidates: [keys.users], success });

export const useUpdateUser = () =>
  useApiMutation(
    ({ id, body }: { id: string; body: BodyOf<"UsersController_update_v1"> }) =>
      callData(() => http.PATCH("/api/v1/users/{id}", { ...byId(id), body })),
    { ...onUsers("User updated."), inlineError: true },
  );

export const useChangeUserRole = () =>
  useApiMutation(
    ({ id, role }: { id: string; role: GlobalRole }) =>
      callData(() =>
        http.PUT("/api/v1/users/{id}/role", { ...byId(id), body: { role } }),
      ),
    { ...onUsers("Role changed."), inlineError: true },
  );

type Suspension = BodyOf<"UsersController_suspend_v1">;

const suspendUser = ({ id, body }: { id: string; body: Suspension }) =>
  callData(() => http.POST("/api/v1/users/{id}/suspend", { ...byId(id), body }));

export const useSuspendUser = () =>
  useApiMutation(suspendUser, {
    ...onUsers("User suspended."),
    inlineError: true,
  });

export const useSuspendUsers = () =>
  useBulkMutation(suspendUser, {
    invalidates: [keys.users],
    done: (count) => `${count} suspended.`,
  });

export const useReactivateUser = () =>
  useApiMutation(
    (id: string) =>
      callData(() => http.POST("/api/v1/users/{id}/reactivate", byId(id))),
    onUsers("User reactivated."),
  );

export const useSendPasswordReset = () =>
  useApiMutation(
    (id: string) =>
      callData(() => http.POST("/api/v1/users/{id}/password-reset", byId(id))),
    onUsers("Password reset link sent."),
  );

export const useResetUserMfa = () =>
  useApiMutation(
    (id: string) =>
      callData(() => http.POST("/api/v1/users/{id}/mfa/reset", byId(id))),
    onUsers("Second factors removed."),
  );

const deleteUser = (id: string) =>
  callData(() => http.DELETE("/api/v1/users/{id}", byId(id)));

export const useDeleteUser = () =>
  useApiMutation(deleteUser, onUsers("User deleted."));

export const useDeleteUsers = () =>
  useBulkMutation(deleteUser, {
    invalidates: [keys.users],
    done: (count) => `${count} deleted.`,
  });

export const useRestoreUser = () =>
  useApiMutation(
    (id: string) =>
      callData(() => http.POST("/api/v1/users/{id}/restore", byId(id))),
    onUsers("User restored."),
  );

export const useDeleteUserPermanently = () =>
  useApiMutation(
    (id: string) =>
      callData(() => http.DELETE("/api/v1/users/{id}/permanent", byId(id))),
    onUsers("User permanently deleted."),
  );

export const useRevokeUserSession = () =>
  useApiMutation(
    (path: { userId: string; id: string }) =>
      callData(() =>
        http.DELETE("/api/v1/users/{userId}/sessions/{id}", {
          params: { path },
        }),
      ),
    onUsers("Session signed out."),
  );

export const useRevokeUserSessions = () =>
  useApiMutation(
    (userId: string) =>
      callData(() =>
        http.DELETE("/api/v1/users/{userId}/sessions", {
          params: { path: { userId } },
        }),
      ),
    onUsers("Every session of this user was signed out."),
  );
