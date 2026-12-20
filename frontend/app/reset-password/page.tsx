"use client";

import * as React from "react";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, MailWarning } from "lucide-react";

import {
  AuthResult,
  AuthShell,
  BackToSignIn,
} from "@/components/auth/auth-shell";
import { PasswordStrength } from "@/components/auth/password-strength";
import {
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
} from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useLinkParams } from "@/hooks/use-link-params";
import { isApiError } from "@/lib/api/errors";
import { signIn } from "@/lib/auth/auth-client";
import { passwordPairSchema } from "@/lib/validation";

export default function ResetPasswordPage() {
  const link = useLinkParams("token", "error");
  const [state, setState] = React.useState<"form" | "done" | "expired">("form");

  // Read from the address bar right after the first render.
  if (!link) return null;

  if (state === "done") {
    return (
      <AuthShell
        title="Password updated"
        description="Every open session was signed out."
      >
        <AuthResult icon={CheckCircle2}>
          <p>You can now sign in with your new password.</p>
          <Button asChild>
            <Link href="/login">Continue to sign in</Link>
          </Button>
        </AuthResult>
      </AuthShell>
    );
  }

  if (state === "expired" || link.error || !link.token) {
    return (
      <AuthShell
        title="Link unavailable"
        description="This reset link is not valid or has expired."
        footer={<BackToSignIn />}
      >
        <AuthResult icon={MailWarning} tone="destructive">
          <p>Reset links work once, for 30 minutes. Request a fresh one.</p>
          <Button asChild>
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
        </AuthResult>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Set a new password"
      description="Choose a strong password you haven't used before."
      footer={<BackToSignIn />}
    >
      <ResetForm
        token={link.token}
        onDone={() => setState("done")}
        onExpired={() => setState("expired")}
      />
    </AuthShell>
  );
}

function ResetForm({
  token,
  onDone,
  onExpired,
}: {
  token: string;
  onDone: () => void;
  onExpired: () => void;
}) {
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(passwordPairSchema),
    defaultValues: { newPassword: "", confirmPassword: "" },
  });
  const newPassword = useWatch({ control, name: "newPassword" });

  const submit = handleSubmit(async (values) => {
    try {
      await signIn.resetPassword({ token, newPassword: values.newPassword });
      onDone();
    } catch (error) {
      if (isApiError(error, "INVALID_TOKEN")) onExpired();
      else showErrors(error, setError);
    }
  });

  return (
    <form noValidate onSubmit={submit}>
      <FieldGroup>
        <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
        <PasswordField
          control={control}
          name="newPassword"
          label="New password"
          autoComplete="new-password"
          autoFocus
          className="h-11"
        />
        <PasswordStrength value={newPassword} />
        <PasswordField
          control={control}
          name="confirmPassword"
          label="Confirm password"
          autoComplete="new-password"
          className="h-11"
        />
        <SubmitButton
          pending={isSubmitting}
          className="h-11 w-full font-semibold"
        >
          Reset password
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}
