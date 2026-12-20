"use client";

import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LockKeyhole, LogOut } from "lucide-react";
import { z } from "zod";

import { PasswordStrength } from "@/components/auth/password-strength";
import {
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
} from "@/components/forms/fields";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { useChangePassword } from "@/lib/api/account";
import { isApiError } from "@/lib/api/errors";
import { passwordPairSchema } from "@/lib/validation";

const schema = passwordPairSchema
  .and(
    z.object({
      currentPassword: z.string().min(1, "Enter your current password."),
    }),
  )
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password different from the current one.",
  });

export function PasswordCard() {
  const change = useChangePassword();
  const {
    control,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting, isDirty, submitCount },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", confirmPassword: "" },
  });
  const newPassword = useWatch({ control, name: "newPassword" });

  const submit = handleSubmit(async ({ currentPassword, newPassword }) => {
    try {
      await change.mutateAsync({ currentPassword, newPassword });
      reset();
    } catch (error) {
      if (isApiError(error, "INVALID_PASSWORD")) {
        setError(
          "currentPassword",
          { message: "The current password is incorrect." },
          { shouldFocus: true },
        );
      } else showErrors(error, setError);
    }
  });

  return (
    <form noValidate onSubmit={submit}>
      <Card className="overflow-hidden border-primary/10 bg-card/95 shadow-xl shadow-foreground/5">
        <CardHeader className="gap-4">
          <div className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <LockKeyhole className="size-5" />
          </div>
          <div>
            <CardTitle>Change password</CardTitle>
            <CardDescription>
              Update your password without leaving the dashboard.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
            <PasswordField
              control={control}
              name="currentPassword"
              label="Current password"
              autoComplete="current-password"
            />
            <PasswordField
              control={control}
              name="newPassword"
              label="New password"
              autoComplete="new-password"
            />
            <PasswordStrength value={newPassword} />
            <PasswordField
              control={control}
              name="confirmPassword"
              label="Confirm new password"
              autoComplete="new-password"
            />
          </FieldGroup>
        </CardContent>
        <CardFooter className="flex-col items-stretch gap-3 border-t pt-4">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <LogOut className="size-3.5" />
            Your other sessions and trusted devices are signed out.
          </p>
          <SubmitButton
            pending={isSubmitting}
            disabled={!isDirty}
            className="h-10 w-full"
          >
            Update password
          </SubmitButton>
        </CardFooter>
      </Card>
    </form>
  );
}
