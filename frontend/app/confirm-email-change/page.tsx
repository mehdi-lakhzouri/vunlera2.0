"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Loader2, MailWarning } from "lucide-react";

import { ApiError } from "@/lib/api/client";
import { profileApi } from "@/lib/api/endpoints";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";

type State =
  | { status: "confirming" }
  | { status: "success" }
  | { status: "error"; message: string };

const ERROR_MESSAGES: Record<string, string> = {
  EMAIL_CHANGE_TOKEN_INVALID: "This link is invalid or has expired.",
  EMAIL_CHANGE_TOKEN_EXPIRED: "This link is invalid or has expired.",
  EMAIL_CHANGE_EMAIL_TAKEN: "That email address is already in use.",
};

const backToProfile = (
  <Link
    href="/dashboard/profile"
    className="inline-flex items-center gap-1 hover:text-foreground"
  >
    <ArrowLeft className="size-3.5" /> Back to profile
  </Link>
);

export default function ConfirmEmailChangePage() {
  const [state, setState] = React.useState<State>({ status: "confirming" });
  // Guard against React's double-invoked effect in dev — the token is single-use.
  const ranRef = React.useRef(false);

  React.useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;

    const token = new URLSearchParams(window.location.search).get("token");
    // Route the missing-token case through the same async rejection path so no
    // setState runs synchronously inside the effect body
    // (react-hooks/set-state-in-effect). A missing token yields the generic
    // "invalid or expired" message, identical to before.
    const confirm = token
      ? profileApi.confirmEmailChange(token)
      : Promise.reject(new Error("MISSING_TOKEN"));

    void confirm
      .then(() => setState({ status: "success" }))
      .catch((error) => {
        const code = error instanceof ApiError ? error.code : "UNKNOWN";
        setState({
          status: "error",
          message:
            ERROR_MESSAGES[code] ?? "This link is invalid or has expired.",
        });
      });
  }, []);

  if (state.status === "confirming") {
    return (
      <AuthShell
        title="Confirming your email"
        description="Applying your email change…"
      >
        <div
          className="flex flex-col items-center gap-4 py-6 text-center"
          aria-busy="true"
        >
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Loader2 className="size-6 animate-spin" />
          </span>
          <p className="text-sm text-muted-foreground">
            This only takes a moment.
          </p>
        </div>
      </AuthShell>
    );
  }

  if (state.status === "success") {
    return (
      <AuthShell
        title="Email updated"
        description="Your email address has been changed and all sessions were signed out."
        footer={backToProfile}
      >
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <CheckCircle2 className="size-6" />
          </span>
          <p className="text-sm text-muted-foreground">
            Email updated successfully. Please log in again with your new
            address.
          </p>
          <Button asChild className="rounded-2xl">
            <Link href="/login">Go to login</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Link unavailable"
      description={state.message}
      footer={backToProfile}
    >
      <div className="flex flex-col items-center gap-4 py-4 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <MailWarning className="size-6" />
        </span>
        <p className="text-sm text-muted-foreground">
          Email verification links are single-use and expire after 24 hours. You
          can start the change again from your profile.
        </p>
        <Button asChild variant="outline" className="rounded-2xl">
          <Link href="/dashboard/profile">Go to profile</Link>
        </Button>
      </div>
    </AuthShell>
  );
}
