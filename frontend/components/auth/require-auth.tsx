"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, ShieldX } from "lucide-react";
import { useAuth } from "@/lib/auth/auth-context";

function FullScreenLoader() {
  return (
    <div className="flex min-h-svh items-center justify-center">
      <Loader2 className="size-6 animate-spin text-muted-foreground" />
    </div>
  );
}

/** Gate for authenticated areas. Redirects to /login when unauthenticated. */
export function RequireAuth({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();

  React.useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  if (status !== "authenticated") return <FullScreenLoader />;
  return <>{children}</>;
}

/** Gate for ADMIN-only areas. Assumes it renders inside RequireAuth. */
export function RequireAdmin({ children }: { children: React.ReactNode }) {
  const { status, isAdmin } = useAuth();

  if (status === "loading") return <FullScreenLoader />;

  if (!isAdmin) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <ShieldX className="size-6" />
        </span>
        <h2 className="text-lg font-semibold">Admin access required</h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          You don&apos;t have permission to view this page. Contact an
          administrator if you believe this is a mistake.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}
