"use client";

import * as React from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowLeft, Loader2, MailCheck } from "lucide-react";
import { toast } from "sonner";

import { authApi } from "@/lib/api/endpoints";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";

const schema = z.object({
  email: z.string().min(1, "Email is required.").email("Enter a valid email."),
});
type Values = z.infer<typeof schema>;

const RESEND_COOLDOWN_SECONDS = 30;

export default function ForgotPasswordPage() {
  const [sent, setSent] = React.useState(false);
  const [sentTo, setSentTo] = React.useState("");
  const [cooldown, setCooldown] = React.useState(0);
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { email: "" } });

  // Tick the resend cooldown down to zero.
  React.useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  async function submit(email: string) {
    try {
      // Always succeeds with a generic message (no account enumeration).
      await authApi.forgotPassword(email);
    } catch {
      // Even on rate-limit we keep the message generic.
    } finally {
      setSent(true);
      setSentTo(email);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      toast.success("Check your inbox for a reset link.");
    }
  }

  async function onSubmit(values: Values) {
    await submit(values.email);
  }

  async function onResend() {
    if (cooldown > 0) return;
    await submit(getValues("email") || sentTo);
  }

  if (sent) {
    return (
      <AuthShell
        title="Check your email"
        description="If an account exists for that email, we've sent a password reset link."
        footer={
          <Link href="/login" className="inline-flex items-center gap-1 hover:text-foreground">
            <ArrowLeft className="size-3.5" /> Back to sign in
          </Link>
        }
      >
        <div className="flex flex-col items-center gap-4 py-4 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <MailCheck className="size-6" />
          </span>
          {sentTo ? (
            <p className="text-sm text-muted-foreground">
              Sent to <span className="font-medium text-foreground">{sentTo}</span>.
              The link expires in 1 hour.
            </p>
          ) : null}
          <p className="text-sm text-muted-foreground">
            Didn&apos;t get it? Check your spam folder or resend below.
          </p>
          <div className="flex w-full flex-col gap-2">
            <Button
              className="rounded-2xl"
              onClick={onResend}
              disabled={cooldown > 0}
            >
              {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend link"}
            </Button>
            <Button
              variant="ghost"
              className="rounded-2xl"
              onClick={() => {
                setSent(false);
                setCooldown(0);
              }}
            >
              Use another email
            </Button>
          </div>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Forgot password"
      description="Enter your account email and we'll send you a reset link."
      footer={
        <Link href="/login" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-3.5" /> Back to sign in
        </Link>
      }
    >
      <form noValidate onSubmit={handleSubmit(onSubmit)}>
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              className="h-11 rounded-2xl"
              aria-invalid={!!errors.email}
              {...register("email")}
            />
            <FieldError>{errors.email?.message}</FieldError>
          </Field>
          <Button
            type="submit"
            disabled={isSubmitting}
            className="h-11 w-full rounded-2xl font-semibold"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Sending…
              </>
            ) : (
              "Send reset link"
            )}
          </Button>
        </FieldGroup>
      </form>
    </AuthShell>
  );
}
