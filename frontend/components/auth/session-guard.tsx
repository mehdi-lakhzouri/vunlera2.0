"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { CloudOff, ShieldX } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Spinner } from "@/components/ui/spinner";
import type { Permission } from "@/lib/auth/permissions";
import { destination, loginPath, useSession } from "@/lib/auth/session";

export function FullScreenLoader() {
  return (
    <div className="flex min-h-svh items-center justify-center">
      <Spinner className="size-6 text-muted-foreground" />
    </div>
  );
}

export function ApiUnreachable({ onRetry }: { onRetry: () => void }) {
  return (
    <Empty className="min-h-svh">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CloudOff />
        </EmptyMedia>
        <EmptyTitle>The service is unavailable</EmptyTitle>
        <EmptyDescription>
          The API did not answer. Check your connection, then retry.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="outline" onClick={onRetry}>
          Retry
        </Button>
      </EmptyContent>
    </Empty>
  );
}

/** Shows the application to a complete session, and leads the others to theirs. */
export function SessionGuard({ children }: { children: React.ReactNode }) {
  const { user, status, refresh } = useSession();
  const router = useRouter();
  const ready = user?.mfaStatus === "satisfied";

  React.useEffect(() => {
    if (status === "anonymous") router.replace(loginPath());
    else if (user && !ready) {
      router.replace(
        destination(user, window.location.pathname + window.location.search),
      );
    }
  }, [status, user, ready, router]);

  if (status === "unreachable") {
    return <ApiUnreachable onRetry={() => void refresh()} />;
  }
  return ready ? children : <FullScreenLoader />;
}

/** Inside SessionGuard. The API refuses the same requests on its own. */
export function RequirePermission({
  permission,
  children,
}: {
  permission: Permission;
  children: React.ReactNode;
}) {
  const { can } = useSession();
  return can(permission) ? children : <AccessDenied />;
}

export function AccessDenied({
  description = "Your role does not allow it. Contact an administrator if you believe this is a mistake.",
}: {
  description?: string;
}) {
  return (
    <Empty className="py-24">
      <EmptyHeader>
        <EmptyMedia
          variant="icon"
          className="bg-destructive/10 text-destructive"
        >
          <ShieldX />
        </EmptyMedia>
        <EmptyTitle>You can&apos;t open this page</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}
