"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  MailWarning,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import { AuthShell } from "@/components/auth/auth-shell";
import {
  PASSWORD_POLICY,
  PasswordStrength,
} from "@/components/auth/password-strength";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";

const schema = z
  .object({
    newPassword: z
      .string()
      .regex(
        PASSWORD_POLICY,
        "Min 8 chars with upper, lower, number, and special character.",
      ),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, {
    message: "Passwords do not match.",
    path: ["confirm"],
  });
type Values = z.infer<typeof schema>;

const ERROR_MESSAGES: Record<string, string> = {
  PASSWORD_RESET_TOKEN_INVALID: "This reset link is invalid.",
  PASSWORD_RESET_TOKEN_EXPIRED: "This reset link has expired.",
  PASSWORD_RESET_TOKEN_CONSUMED: "This reset link has already been used.",
  AUTH_PASSWORD_REUSED: "Choose a password different from your current one.",
  RATE_LIMIT_EXCEEDED: "Too many attempts. Please wait a moment and retry.",
};

type VerifyState =
  | { status: "verifying" }
  | { status: "valid"; email: string }
  | { status: "invalid"; code: string; message: string };

const backToSignIn = (
  <Link
    href="/login"
    className="inline-flex items-center gap-1 hover:text-foreground"
  >
    <ArrowLeft className="size-3.5" /> Back to sign in
  </Link>
);

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = React.useState<string | null>(null);
  const [verify, setVerify] = React.useState<VerifyState>({
    status: "verifying",
  });
  const [show, setShow] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [done, setDone] = React.useState(false);

  // Read the token from the URL once on mount.
  React.useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("token");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setToken(t ?? "");
  }, []);

  // Validate the token before showing the form (no consumption).
  React.useEffect(() => {
    if (token === null) return;
    if (token === "") {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setVerify({
        status: "invalid",
        code: "PASSWORD_RESET_TOKEN_INVALID",
        message: "This reset link is missing its token.",
      });
      return;
    }
    let active = true;
    void authApi
      .verifyResetToken(token)
      .then(({ data }) => {
        if (active) setVerify({ status: "valid", email: data.email });
      })
      .catch((error) => {
        if (!active) return;
        const code = error instanceof ApiError ? error.code : "UNKNOWN";
        setVerify({
          status: "invalid",
          code,
          message: ERROR_MESSAGES[code] ?? "This reset link can't be used.",
        });
      });
    return () => {
      active = false;
    };
  }, [token]);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { newPassword: "", confirm: "" },
  });
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = form;
  const newPassword = useWatch({ control, name: "newPassword" }) ?? "";

  async function onSubmit(values: Values) {
    if (!token) return;
    setServerError(null);
    try {
      await authApi.resetPassword(token, values.newPassword);
      setDone(true);
      toast.success("Password reset. Please sign in.");
      setTimeout(() => router.push("/login"), 2500);
    } catch (error) {
      const message =
        error instanceof ApiError
          ? (ERROR_MESSAGES[error.code] ?? error.message)
          : "Something went wrong. Please try again.";
      setServerError(message);
    }
  }

  // ── Success ────────────────────────────────────────────────────────────────
  if (done) {
    return (
      <AuthShell
        title="Password updated"
        description="Your password has been changed and all other sessions were signed out."
        footer={backToSignIn}
      >
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <CheckCircle2 className="size-6" />
          </span>
          <p className="text-sm text-muted-foreground">
            Redirecting you to sign in…
          </p>
          <Button asChild className="rounded-2xl">
            <Link href="/login">Continue to sign in</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  // ── Verifying ──────────────────────────────────────────────────────────────
  if (verify.status === "verifying") {
    return (
      <AuthShell title="Reset password" description="Validating your link…">
        <div className="space-y-4" aria-busy="true" aria-label="Validating link">
          <Skeleton className="h-11 rounded-2xl" />
          <Skeleton className="h-11 rounded-2xl" />
          <Skeleton className="h-11 rounded-2xl" />
        </div>
      </AuthShell>
    );
  }

  // ── Invalid / expired / used ────────────────────────────────────────────────
  if (verify.status === "invalid") {
    const expired = verify.code === "PASSWORD_RESET_TOKEN_EXPIRED";
    return (
      <AuthShell
        title={expired ? "Link expired" : "Link unavailable"}
        description={verify.message}
        footer={backToSignIn}
      >
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <MailWarning className="size-6" />
          </span>
          <p className="text-sm text-muted-foreground">
            Reset links are single-use and expire for your security. Request a
            fresh one to continue.
          </p>
          <Button asChild className="rounded-2xl">
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  // ── Valid → show the form ───────────────────────────────────────────────────
  return (
    <AuthShell
      title="Set a new password"
      description="Choose a strong password you haven't used before."
      footer={backToSignIn}
    >
      <div className="mb-5 flex justify-center">
        <Badge variant="secondary" className="gap-1.5">
          <ShieldCheck className="size-3.5" />
          Resetting for {verify.email}
        </Badge>
      </div>

      <form noValidate onSubmit={handleSubmit(onSubmit)}>
        <FieldGroup>
          {serverError ? (
            <div
              role="alert"
              className="animate-shake flex items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            >
              <AlertCircle className="size-4 shrink-0" />
              {serverError}
            </div>
          ) : null}

          <Field>
            <FieldLabel htmlFor="newPassword">New password</FieldLabel>
            <div className="relative">
              <Input
                id="newPassword"
                type={show ? "text" : "password"}
                autoComplete="new-password"
                placeholder="••••••••"
                className="h-11 rounded-2xl pr-11"
                aria-invalid={!!errors.newPassword}
                {...register("newPassword")}
              />
              <button
                type="button"
                onClick={() => setShow((v) => !v)}
                aria-label={show ? "Hide password" : "Show password"}
                aria-pressed={show}
                className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-2xl text-muted-foreground hover:text-foreground"
              >
                {show ? (
                  <EyeOff className="size-4" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            </div>
            <FieldError>{errors.newPassword?.message}</FieldError>
          </Field>

          <PasswordStrength value={newPassword} />

          <Field>
            <FieldLabel htmlFor="confirm">Confirm password</FieldLabel>
            <Input
              id="confirm"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              placeholder="••••••••"
              className="h-11 rounded-2xl"
              aria-invalid={!!errors.confirm}
              {...register("confirm")}
            />
            <FieldError>{errors.confirm?.message}</FieldError>
          </Field>

          <Button
            type="submit"
            disabled={isSubmitting}
            className="h-11 w-full rounded-2xl font-semibold"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Resetting…
              </>
            ) : (
              "Reset password"
            )}
          </Button>
        </FieldGroup>
      </form>
    </AuthShell>
  );
}
