"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";
import {
  CHANGE_PASSWORD_PATH,
  PROFILE_COMPLETE_PATH,
} from "@/lib/auth/onboarding";

function FullScreenLoader() {
  return (
    <div className="flex min-h-svh items-center justify-center">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  );
}

/**
 * Gate for the dashboard. Assumes it renders inside {@link RequireAuth}, so the
 * user is authenticated. Users who still need to change their temporary password
 * or complete their profile are pushed to the matching onboarding step and never
 * see dashboard content.
 */
export function RequireOnboarded({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();

  const needsPasswordChange = user?.mustChangePassword ?? false;
  const needsProfile = !needsPasswordChange && !(user?.profileCompleted ?? true);

  React.useEffect(() => {
    if (needsPasswordChange) router.replace(CHANGE_PASSWORD_PATH);
    else if (needsProfile) router.replace(PROFILE_COMPLETE_PATH);
  }, [needsPasswordChange, needsProfile, router]);

  if (needsPasswordChange || needsProfile) return <FullScreenLoader />;
  return <>{children}</>;
}
