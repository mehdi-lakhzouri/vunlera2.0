"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  MailCheck,
} from "lucide-react";

import { ApiError } from "@/lib/api/client";
import { profileApi } from "@/lib/api/endpoints";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const schema = z.object({
  newEmail: z.string().email("Enter a valid email address."),
  currentPassword: z.string().min(1, "Enter your current password."),
});
type Values = z.infer<typeof schema>;

const ERROR_MESSAGES: Record<string, string> = {
  AUTH_INVALID_CURRENT_PASSWORD: "The current password is incorrect.",
  EMAIL_CHANGE_EMAIL_TAKEN: "That email address is already in use.",
  RATE_LIMIT_EXCEEDED: "Too many attempts. Please wait a moment and retry.",
};

export function EmailChangeCard({ currentEmail }: { currentEmail: string }) {
  const [open, setOpen] = React.useState(false);
  const [show, setShow] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [sentTo, setSentTo] = React.useState<string | null>(null);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { newEmail: "", currentPassword: "" },
  });
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = form;

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      reset();
      setServerError(null);
      setSentTo(null);
      setShow(false);
    }
  }

  async function onSubmit(values: Values) {
    setServerError(null);
    try {
      await profileApi.requestEmailChange(
        values.newEmail.trim(),
        values.currentPassword,
      );
      setSentTo(values.newEmail.trim());
    } catch (error) {
      const message =
        error instanceof ApiError
          ? (ERROR_MESSAGES[error.code] ?? error.message)
          : "Could not start the email change. Please try again.";
      setServerError(message);
    }
  }

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail className="size-4" />
            Email address
          </CardTitle>
          <CardDescription>
            Changing your email requires verification from the new address.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="min-w-0 flex-1 space-y-1.5">
            <Label htmlFor="current-email">Current email</Label>
            <Input
              id="current-email"
              readOnly
              value={currentEmail}
              className="h-10"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-10 shrink-0"
            onClick={() => setOpen(true)}
          >
            Change email
          </Button>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change email address</DialogTitle>
            <DialogDescription>
              We&apos;ll send a verification link to the new address to confirm
              the change.
            </DialogDescription>
          </DialogHeader>

          {sentTo ? (
            <div className="flex flex-col items-center gap-3 py-4 text-center">
              <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <MailCheck className="size-6" />
              </span>
              <p className="text-sm text-muted-foreground">
                A verification email has been sent to{" "}
                <span className="font-medium text-foreground">{sentTo}</span>.
                Check your inbox and click the link to confirm the change. The
                link expires in 24 hours.
              </p>
            </div>
          ) : (
            <form
              id="email-change-form"
              noValidate
              onSubmit={handleSubmit(onSubmit)}
            >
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

                <Field data-invalid={!!errors.newEmail}>
                  <FieldLabel htmlFor="newEmail">New email address</FieldLabel>
                  <Input
                    id="newEmail"
                    type="email"
                    autoComplete="email"
                    placeholder="you@company.com"
                    className="h-10"
                    aria-invalid={!!errors.newEmail}
                    {...register("newEmail")}
                  />
                  <FieldError>{errors.newEmail?.message}</FieldError>
                </Field>

                <Field data-invalid={!!errors.currentPassword}>
                  <FieldLabel htmlFor="currentPassword">
                    Current password
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="currentPassword"
                      type={show ? "text" : "password"}
                      autoComplete="current-password"
                      className="h-10 pr-11"
                      aria-invalid={!!errors.currentPassword}
                      {...register("currentPassword")}
                    />
                    <button
                      type="button"
                      onClick={() => setShow((v) => !v)}
                      aria-label={show ? "Hide password" : "Show password"}
                      aria-pressed={show}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
                    >
                      {show ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                  <FieldError>{errors.currentPassword?.message}</FieldError>
                </Field>
              </FieldGroup>
            </form>
          )}

          <DialogFooter>
            {sentTo ? (
              <Button onClick={() => handleOpenChange(false)}>Done</Button>
            ) : (
              <>
                <Button
                  variant="outline"
                  type="button"
                  onClick={() => handleOpenChange(false)}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="email-change-form"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" /> Sending…
                    </>
                  ) : (
                    "Send verification email"
                  )}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
