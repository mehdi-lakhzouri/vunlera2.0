"use client";

import Link from "next/link";
import { CheckCircle2, MailCheck, MailWarning } from "lucide-react";

import { AuthResult, AuthShell } from "@/components/auth/auth-shell";
import { ApiUnreachable, FullScreenLoader } from "@/components/auth/session-guard";
import { Button } from "@/components/ui/button";
import { useLinkParams } from "@/hooks/use-link-params";
import { useSession } from "@/lib/auth/session";

/**
 * Where both links of an e-mail change lead, after the API has handled them: the
 * approval sent to the current address, then the confirmation sent to the new one.
 * Only the second closes the sessions, which is how they are told apart.
 */
export default function ConfirmEmailChangePage() {
  const link = useLinkParams("error");
  const { user, status, refresh } = useSession();

  if (status === "unreachable") {
    return <ApiUnreachable onRetry={() => void refresh()} />;
  }
  if (!link || status === "loading") return <FullScreenLoader />;

  if (link.error) {
    return (
      <AuthShell
        title="Link unavailable"
        description="This link is not valid or has expired."
      >
        <AuthResult icon={MailWarning} tone="destructive">
          <p>
            Email links work for 24 hours. You can start the change again from
            your profile.
          </p>
          <Button asChild variant="outline">
            <Link href="/dashboard/profile">Go to profile</Link>
          </Button>
        </AuthResult>
      </AuthShell>
    );
  }

  if (user) {
    return (
      <AuthShell
        title="Change approved"
        description="One more step: confirm the new address."
      >
        <AuthResult icon={MailCheck}>
          <p>
            We have sent a link to your new address. Until you open it, you
            still sign in with{" "}
            <span className="font-medium text-foreground">{user.email}</span>.
          </p>
          <Button asChild variant="outline">
            <Link href="/dashboard/profile">Back to profile</Link>
          </Button>
        </AuthResult>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Link accepted" description="Thank you for confirming.">
      <AuthResult icon={CheckCircle2}>
        <p>
          If you opened it from your new address, sign in with that address:
          every session was closed. If you opened it from your current address,
          now open the link sent to the new one.
        </p>
        <Button asChild>
          <Link href="/login">Go to sign in</Link>
        </Button>
      </AuthResult>
    </AuthShell>
  );
}
