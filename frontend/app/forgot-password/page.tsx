"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import { z } from "zod";

import {
  AuthResult,
  AuthShell,
  BackToSignIn,
} from "@/components/auth/auth-shell";
import { useCaptcha } from "@/components/auth/captcha";
import {
  FormAlert,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { signIn } from "@/lib/auth/auth-client";
import { emailSchema } from "@/lib/validation";

const schema = z.object({ email: emailSchema });

const RESEND_COOLDOWN_SECONDS = 30;

export default function ForgotPasswordPage() {
  const [sentTo, setSentTo] = React.useState<string>();
  const [cooldown, setCooldown] = React.useState(0);
  const captcha = useCaptcha();
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { email: "" },
  });

  React.useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  const submit = handleSubmit(async ({ email }) => {
    try {
      await captcha.solve((token) => signIn.requestPasswordReset(email, token));
      setSentTo(email);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    } catch (error) {
      showErrors(error, setError);
    }
  });

  return (
    <AuthShell
      title={sentTo ? "Check your email" : "Forgot password"}
      description={
        sentTo
          ? "If an account exists for this address, a reset link is on its way."
          : "Enter your account email and we'll send you a reset link."
      }
      footer={<BackToSignIn />}
    >
      <form noValidate onSubmit={submit}>
        <FieldGroup>
          <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
          {sentTo ? (
            <AuthResult icon={MailCheck}>
              <p>
                Sent to{" "}
                <span className="font-medium text-foreground">{sentTo}</span>.
                The link works for 30 minutes.
              </p>
              <p>Didn&apos;t get it? Check your spam folder or resend below.</p>
            </AuthResult>
          ) : (
            <TextField
              control={control}
              name="email"
              label="Email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@company.com"
              className="h-11"
            />
          )}

          {captcha.widget}

          <div className="flex flex-col gap-2">
            <SubmitButton
              pending={isSubmitting}
              disabled={cooldown > 0}
              className="h-11 w-full font-semibold"
            >
              {!sentTo
                ? "Send reset link"
                : cooldown > 0
                  ? `Resend in ${cooldown}s`
                  : "Resend link"}
            </SubmitButton>
            {sentTo ? (
              <Button
                type="button"
                variant="ghost"
                onClick={() => {
                  setSentTo(undefined);
                  setCooldown(0);
                }}
              >
                Use another email
              </Button>
            ) : null}
          </div>
        </FieldGroup>
      </form>
    </AuthShell>
  );
}
