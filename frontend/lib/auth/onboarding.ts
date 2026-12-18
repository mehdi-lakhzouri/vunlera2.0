import type { AuthUser } from "@/lib/api/types";

export const CHANGE_PASSWORD_PATH = "/change-password";
export const PROFILE_COMPLETE_PATH = "/profile/complete";
export const DASHBOARD_PATH = "/dashboard";

type OnboardingFlags = Pick<AuthUser, "mustChangePassword" | "profileCompleted">;

/**
 * Single source of truth for where an authenticated user belongs based on
 * their onboarding state. Mirrors the backend gating: a temporary password must
 * be changed first, then the profile completed, before the dashboard.
 */
export function onboardingPath(user: OnboardingFlags): string {
  if (user.mustChangePassword) return CHANGE_PASSWORD_PATH;
  if (!user.profileCompleted) return PROFILE_COMPLETE_PATH;
  return DASHBOARD_PATH;
}
