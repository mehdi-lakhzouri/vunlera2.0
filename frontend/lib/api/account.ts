import { useQuery } from "@tanstack/react-query";

import { account } from "@/lib/auth/auth-client";
import { isApiError } from "./errors";
import { callData, http } from "./http";
import type { BodyOf, CurrentUser } from "./models";
import { keys, useApiMutation } from "./query";

/** Null without a session, which is not an error. */
export const meQuery = {
  queryKey: keys.me,
  queryFn: async (): Promise<CurrentUser | null> => {
    try {
      return await callData(() => http.GET("/api/v1/users/me"));
    } catch (error) {
      if (isApiError(error) && error.status === 401) return null;
      throw error;
    }
  },
  staleTime: 5 * 60_000,
};

export const useProfile = () =>
  useQuery({
    queryKey: keys.profile,
    queryFn: () => callData(() => http.GET("/api/v1/users/me/profile")),
  });

export const useUpdateProfile = () =>
  useApiMutation(
    (body: BodyOf<"UsersController_updateOwnProfile_v1">) =>
      callData(() => http.PATCH("/api/v1/users/me/profile", { body })),
    {
      invalidates: [keys.profile, keys.me],
      success: "Profile updated.",
      inlineError: true,
    },
  );

export const useAccountSecurity = (enabled = true) =>
  useQuery({
    queryKey: keys.security,
    queryFn: () => callData(() => http.GET("/api/v1/users/me/security")),
    enabled,
  });

export const reauthenticate = (
  body: BodyOf<"AccountSecurityController_reauthenticate_v1">,
) =>
  callData(() => http.POST("/api/v1/sessions/current/reauthenticate", { body }));

export const useChangePassword = () =>
  useApiMutation(account.changePassword, {
    // The other sessions have ended.
    invalidates: [keys.sessions],
    success: "Password changed. Your other sessions were signed out.",
    inlineError: true,
  });

export const useChangeEmail = () =>
  useApiMutation(account.changeEmail, { inlineError: true });

const factors = [keys.security, keys.me];

export const useEnableTotp = () =>
  useApiMutation(account.enableTotp, { inlineError: true });

export const useConfirmTotp = () =>
  useApiMutation(account.confirmTotp, { inlineError: true });

export const useDisableTotp = () =>
  useApiMutation(account.disableTotp, {
    invalidates: factors,
    success: "Authenticator app removed.",
    inlineError: true,
  });

export const useRegenerateRecoveryCodes = () =>
  useApiMutation(account.regenerateRecoveryCodes, {
    invalidates: factors,
    inlineError: true,
  });

export const useAddPasskey = () =>
  useApiMutation(account.addPasskey, {
    invalidates: factors,
    success: "Passkey added.",
    inlineError: true,
  });

export const useRenamePasskey = () =>
  useApiMutation(account.renamePasskey, {
    invalidates: [keys.security],
    success: "Passkey renamed.",
    inlineError: true,
  });

export const useDeletePasskey = () =>
  useApiMutation(account.deletePasskey, {
    invalidates: factors,
    success: "Passkey removed.",
  });

export const useSessions = () =>
  useQuery({
    queryKey: keys.sessions,
    queryFn: () => callData(() => http.GET("/api/v1/sessions")),
  });

export const useRevokeSession = () =>
  useApiMutation(
    (id: string) =>
      callData(() =>
        http.DELETE("/api/v1/sessions/{id}", { params: { path: { id } } }),
      ),
    { invalidates: [keys.sessions], success: "Session signed out." },
  );

export const useRevokeOtherSessions = () =>
  useApiMutation(() => callData(() => http.DELETE("/api/v1/sessions")), {
    invalidates: [keys.sessions],
    success: "Your other sessions were signed out.",
  });
