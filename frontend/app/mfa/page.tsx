"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { KeyRound, Smartphone } from "lucide-react";

import { AuthShell } from "@/components/auth/auth-shell";
import { PasskeyForm } from "@/components/auth/passkey-form";
import { ApiUnreachable, FullScreenLoader } from "@/components/auth/session-guard";
import { TotpSetup } from "@/components/auth/totp-setup";
import { FormAlert, showErrors, SubmitButton } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { signIn } from "@/lib/auth/auth-client";
import {
  destination,
  LOGIN_PATH,
  useSession,
  useSignOut,
} from "@/lib/auth/session";

/** For a session that still misses a second factor: set one up, or use it. */
export default function MfaPage() {
  const router = useRouter();
  const { user, status, refresh } = useSession();
  const { signOut, isSigningOut } = useSignOut();
  const complete = user?.mfaStatus === "satisfied";

  React.useEffect(() => {
    if (status === "anonymous") router.replace(LOGIN_PATH);
    else if (user && complete) router.replace(destination(user));
  }, [status, user, complete, router]);

  if (status === "unreachable") {
    return <ApiUnreachable onRetry={() => void refresh()} />;
  }
  if (!user || complete) return <FullScreenLoader />;

  const enrolling = user.mfaStatus === "enrollment_required";

  return (
    <AuthShell
      title={enrolling ? "Protect your account" : "One more step"}
      description={
        enrolling
          ? "Your role needs a second factor. Set one up to continue."
          : "Your account has a second factor. Use it to continue."
      }
      footer={
        <Button
          variant="link"
          className="text-muted-foreground"
          disabled={isSigningOut}
          onClick={() => signOut()}
        >
          Signed in as {user.email}. Sign out
        </Button>
      }
    >
      {enrolling ? (
        <Tabs defaultValue="totp" className="gap-5">
          <TabsList className="w-full">
            <TabsTrigger value="totp">
              <Smartphone className="size-4" /> Authenticator app
            </TabsTrigger>
            <TabsTrigger value="passkey">
              <KeyRound className="size-4" /> Passkey
            </TabsTrigger>
          </TabsList>
          <TabsContent value="totp">
            <TotpSetup onDone={() => void refresh()} />
          </TabsContent>
          <TabsContent value="passkey" className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Sign in with your fingerprint, your face, the PIN of this device or
              a security key. A passkey counts as two factors.
            </p>
            <PasskeyForm onDone={() => void refresh()} />
          </TabsContent>
        </Tabs>
      ) : (
        <StepUp onDone={refresh} />
      )}
    </AuthShell>
  );
}

function StepUp({ onDone }: { onDone: () => Promise<unknown> }) {
  const {
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm();

  const submit = handleSubmit(async () => {
    try {
      await signIn.passkey();
      await onDone();
    } catch (error) {
      showErrors(error, setError);
    }
  });

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
      <SubmitButton pending={isSubmitting} className="h-11 w-full" autoFocus>
        <KeyRound className="size-4" /> Continue with your passkey
      </SubmitButton>
    </form>
  );
}
