import { useMutation, useQuery } from "@tanstack/react-query";

import { meQuery } from "@/lib/api/account";
import type { CurrentUser } from "@/lib/api/models";
import { account } from "./auth-client";
import { hasPermission, type Permission } from "./permissions";

export type SessionStatus =
  | "loading"
  | "authenticated"
  | "anonymous"
  | "unreachable";

/** Who is signed in, as `GET /users/me` says. Nothing is kept in the browser. */
export function useSession() {
  const { data: user, isPending, isError, refetch } = useQuery(meQuery);

  let status: SessionStatus = "anonymous";
  if (user) status = "authenticated";
  else if (isPending) status = "loading";
  else if (isError) status = "unreachable";

  return {
    user: user ?? null,
    status,
    can: (permission: Permission): boolean =>
      !!user && hasPermission(user.role, permission),
    refresh: refetch,
  };
}

export const HOME_PATH = "/dashboard";
export const LOGIN_PATH = "/login";
export const MFA_PATH = "/mfa";

/** Reloads the application, so that nothing of the account stays in memory. */
export function useSignOut() {
  const { mutate, isPending, isSuccess } = useMutation({
    mutationFn: account.signOut,
    onSuccess: () => window.location.assign(LOGIN_PATH),
  });
  return { signOut: () => mutate(), isSigningOut: isPending || isSuccess };
}

/** The page to come back to, if it is one of this application. */
function requestedPath(): string | null {
  const next = new URLSearchParams(window.location.search).get("next");
  if (!next) return null;
  const url = new URL(next, window.location.origin);
  return url.origin === window.location.origin && next.startsWith("/")
    ? url.pathname + url.search
    : null;
}

const withNext = (path: string, next: string | null) =>
  next && next !== HOME_PATH ? `${path}?next=${encodeURIComponent(next)}` : path;

/** Sends to sign in, then back to the current page. */
export const loginPath = () =>
  withNext(LOGIN_PATH, window.location.pathname + window.location.search);

/** Where an open session leads: the missing second factor comes first. */
export function destination(
  { mfaStatus }: Pick<CurrentUser, "mfaStatus">,
  next = requestedPath(),
): string {
  return mfaStatus === "satisfied"
    ? (next ?? HOME_PATH)
    : withNext(MFA_PATH, next);
}
