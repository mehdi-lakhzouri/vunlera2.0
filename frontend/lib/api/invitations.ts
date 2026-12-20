import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { call, callData, http } from "./http";
import type { BodyOf, CreateInvitation, QueryOf } from "./models";
import { keys, useApiMutation } from "./query";

export type InvitationFilters = QueryOf<"InvitationsController_list_v1">;

export const useInvitations = (query: InvitationFilters, enabled = true) =>
  useQuery({
    queryKey: [...keys.invitations, "list", query],
    queryFn: ({ signal }) =>
      call(() => http.GET("/api/v1/invitations", { params: { query }, signal })),
    placeholderData: keepPreviousData,
    enabled,
  });

/** One invitation, or up to 50: each entry has its own result. */
export const useInvite = () =>
  useApiMutation(
    (invitations: CreateInvitation[]) =>
      callData(() =>
        http.POST("/api/v1/invitations/bulk", { body: { invitations } }),
      ),
    { invalidates: [keys.invitations], inlineError: true },
  );

export const useResendInvitation = () =>
  useApiMutation(
    (id: string) =>
      callData(() =>
        http.POST("/api/v1/invitations/{id}/resend", {
          params: { path: { id } },
        }),
      ),
    { invalidates: [keys.invitations], success: "Invitation sent again." },
  );

export const useRevokeInvitation = () =>
  useApiMutation(
    ({ id, reason }: { id: string; reason?: string }) =>
      callData(() =>
        http.POST("/api/v1/invitations/{id}/revoke", {
          params: { path: { id } },
          body: { reason },
        }),
      ),
    {
      invalidates: [keys.invitations],
      success: "Invitation revoked.",
      inlineError: true,
    },
  );

/* The recipient has no account yet: these two need no session. */

export const useInvitationPreview = (token: string | null) =>
  useQuery({
    queryKey: [...keys.invitations, "preview", token],
    queryFn: () =>
      callData(() =>
        http.POST("/api/v1/invitations/preview", { body: { token: token! } }),
      ),
    enabled: !!token,
    staleTime: Infinity,
    gcTime: 0,
  });

export const useAcceptInvitation = () =>
  useApiMutation(
    (body: BodyOf<"InvitationsController_accept_v1">) =>
      callData(() => http.POST("/api/v1/invitations/accept", { body })),
    { inlineError: true },
  );
