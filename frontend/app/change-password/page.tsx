"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { ApiError, resolveAssetUrl, setAccessToken } from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth/auth-context";
import { onboardingPath } from "@/lib/auth/onboarding";
import { RequireAuth } from "@/components/auth/require-auth";
import { OnboardingSteps } from "@/components/auth/onboarding-steps";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Form } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { LoginThemeToggle } from "@/components/login-theme-toggle";
import { PaletteSwitcher } from "@/components/palette-switcher";

const PASSWORD_POLICY =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const PASSWORD_REQUIREMENTS = [
  { label: "8+ characters", test: (value: string) => value.length >= 8 },
  { label: "Uppercase", test: (value: string) => /[A-Z]/.test(value) },
  { label: "Lowercase", test: (value: string) => /[a-z]/.test(value) },
  { label: "Number", test: (value: string) => /\d/.test(value) },
  {
    label: "Special character",
    test: (value: string) => /[^A-Za-z0-9]/.test(value),
  },
];

const schema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .regex(
        PASSWORD_POLICY,
        "Include upper, lower, number, and a special character.",
      ),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password different from the temporary one.",
  });

type Values = z.infer<typeof schema>;

const ERROR_MESSAGES: Record<string, string> = {
  AUTH_INVALID_CURRENT_PASSWORD: "The current password is incorrect.",
  AUTH_PASSWORD_REUSED: "The new password must differ from the current one.",
  RATE_LIMIT_EXCEEDED: "Too many attempts. Please wait a moment and retry.",
};

function userInitials(
  firstName?: string | null,
  lastName?: string | null,
  email?: string | null,
) {
  const fromNames = `${firstName?.[0] ?? ""}${lastName?.[0] ?? ""}`.trim();
  if (fromNames) return fromNames.toUpperCase();
  return (email?.slice(0, 2) || "U").toUpperCase();
}

function FieldErrorLabel({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <FieldError className="animate-shake flex items-center gap-1.5 text-xs font-medium">
      <AlertCircle className="size-3.5" />
      <span>{message}</span>
    </FieldError>
  );
}

function PasswordToggle({
  show,
  onToggle,
  label,
}: {
  show: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={onToggle}
          className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
        >
          {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function AccountPreview() {
  const { user, status } = useAuth();
  const avatarUrl = resolveAssetUrl(user?.profile?.avatarUrl);
  const displayName =
    user?.profile?.displayName ||
    [user?.profile?.firstName, user?.profile?.lastName]
      .filter(Boolean)
      .join(" ") ||
    "Account";

  if (status === "loading") {
    return (
      <div className="flex items-center gap-3 rounded-3xl border bg-muted/30 p-3">
        <Skeleton className="size-11 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-3 w-44 max-w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-3xl border bg-muted/30 p-3">
      <Avatar className="size-11">
        {avatarUrl ? <AvatarImage src={avatarUrl} alt={displayName} /> : null}
        <AvatarFallback>
          {userInitials(
            user?.profile?.firstName,
            user?.profile?.lastName,
            user?.email,
          )}
        </AvatarFallback>
      </Avatar>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">
          {displayName}
        </p>
        <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
      </div>
      {user?.role ? (
        <Badge variant="outline" className="shrink-0">
          {user.role}
        </Badge>
      ) : null}
    </div>
  );
}

function ChangePasswordForm() {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [showCurrent, setShowCurrent] = React.useState(false);
  const [showNew, setShowNew] = React.useState(false);
  const [showConfirm, setShowConfirm] = React.useState(false);
  const [success, setSuccess] = React.useState(false);

  React.useEffect(() => {
    if (user && !user.mustChangePassword) {
      router.replace(onboardingPath(user));
    }
  }, [user, router]);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onSubmit",
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const {
    control,
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = form;

  async function onSubmit(values: Values) {
    setServerError(null);
    setSuccess(false);
    try {
      const { data } = await authApi.changePassword(values);
      setAccessToken(data.accessToken);
      await refresh();
      setSuccess(true);
      toast.success("Password changed.");
      router.replace(onboardingPath(data.user));
    } catch (error) {
      const message =
        error instanceof ApiError
          ? (ERROR_MESSAGES[error.code] ?? error.message)
          : "Something went wrong. Please try again.";
      setServerError(message);
    }
  }

  const newPassword = useWatch({ control, name: "newPassword" }) ?? "";
  const metRequirements = PASSWORD_REQUIREMENTS.filter((requirement) =>
    requirement.test(newPassword),
  );
  const strengthValue = Math.round(
    (metRequirements.length / PASSWORD_REQUIREMENTS.length) * 100,
  );
  const strengthLabel =
    strengthValue >= 100 ? "Strong" : strengthValue >= 60 ? "Good" : "Weak";
  const strengthTone =
    strengthValue >= 100
      ? "text-primary"
      : strengthValue >= 60
        ? "text-foreground"
        : "text-destructive";
  const submitDisabled = isSubmitting || success;
  const hasFieldErrors = Object.keys(errors).length > 0;

  return (
    <TooltipProvider>
      <Form {...form}>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="w-full">
          <Card className="animate-fade-in-up bg-card/95 shadow-xl shadow-foreground/5 ring-border/70 backdrop-blur">
            <CardHeader className="gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Badge variant="secondary" className="gap-1.5">
                  <ShieldCheck className="size-3.5" />
                  Account security
                </Badge>
                <Badge variant={success ? "default" : "outline"}>
                  {success ? "Updated" : "In progress"}
                </Badge>
              </div>

              <div className="space-y-2">
                <CardTitle className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  Set a new password
                </CardTitle>
                <CardDescription className="max-w-md leading-6">
                  You signed in with a temporary password. Choose a new one to
                  continue.
                </CardDescription>
              </div>

              <AccountPreview />
            </CardHeader>

            <Separator />

            <CardContent className="space-y-6 pt-1">
              {serverError ? (
                <Alert
                  variant="destructive"
                  className="animate-shake border-destructive/30 bg-destructive/10"
                >
                  <AlertCircle className="size-4" />
                  <AlertTitle>Could not change password</AlertTitle>
                  <AlertDescription>{serverError}</AlertDescription>
                </Alert>
              ) : hasFieldErrors ? (
                <Alert
                  variant="destructive"
                  className="animate-shake border-destructive/30 bg-destructive/10"
                >
                  <AlertCircle className="size-4" />
                  <AlertTitle>Some fields need attention</AlertTitle>
                  <AlertDescription>
                    Review the password fields before continuing.
                  </AlertDescription>
                </Alert>
              ) : success ? (
                <Alert className="border-primary/30 bg-primary/10 text-primary">
                  <CheckCircle2 className="size-4" />
                  <AlertTitle>Password changed</AlertTitle>
                  <AlertDescription className="text-primary/80">
                    Redirecting you to the next onboarding step.
                  </AlertDescription>
                </Alert>
              ) : null}

              <FieldGroup className="dashboard-enter">
                <Field data-invalid={!!errors.currentPassword}>
                  <FieldLabel
                    htmlFor="currentPassword"
                    className={cn(
                      errors.currentPassword &&
                        "animate-shake text-destructive",
                    )}
                  >
                    Current password
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="currentPassword"
                      type={showCurrent ? "text" : "password"}
                      autoComplete="current-password"
                      className="h-11 pr-11"
                      aria-invalid={!!errors.currentPassword}
                      disabled={submitDisabled}
                      {...register("currentPassword")}
                    />
                    <PasswordToggle
                      show={showCurrent}
                      onToggle={() => setShowCurrent((value) => !value)}
                      label={
                        showCurrent
                          ? "Hide current password"
                          : "Show current password"
                      }
                    />
                  </div>
                  <FieldErrorLabel message={errors.currentPassword?.message} />
                </Field>

                <Field data-invalid={!!errors.newPassword}>
                  <FieldLabel
                    htmlFor="newPassword"
                    className={cn(
                      errors.newPassword && "animate-shake text-destructive",
                    )}
                  >
                    New password
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="newPassword"
                      type={showNew ? "text" : "password"}
                      autoComplete="new-password"
                      className="h-11 pr-11"
                      aria-invalid={!!errors.newPassword}
                      disabled={submitDisabled}
                      {...register("newPassword")}
                    />
                    <PasswordToggle
                      show={showNew}
                      onToggle={() => setShowNew((value) => !value)}
                      label={showNew ? "Hide new password" : "Show new password"}
                    />
                  </div>
                  <FieldDescription>
                    At least 8 characters with upper, lower, number, and a
                    special character.
                  </FieldDescription>
                  <FieldErrorLabel message={errors.newPassword?.message} />

                  <div className="rounded-3xl border bg-muted/25 p-3">
                    <div className="mb-2 flex items-center justify-between gap-3">
                      <Label className="text-xs text-muted-foreground">
                        Password strength
                      </Label>
                      <span className={cn("text-xs font-medium", strengthTone)}>
                        {newPassword ? strengthLabel : "Not started"}
                      </span>
                    </div>
                    <Progress value={strengthValue} aria-label="Password strength" />
                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {PASSWORD_REQUIREMENTS.map((requirement) => {
                        const met = requirement.test(newPassword);
                        return (
                          <Badge
                            key={requirement.label}
                            variant={met ? "secondary" : "outline"}
                            className={cn(
                              "h-6 justify-start",
                              met && "text-primary",
                            )}
                          >
                            {met ? (
                              <CheckCircle2 className="size-3" />
                            ) : (
                              <AlertCircle className="size-3" />
                            )}
                            {requirement.label}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>
                </Field>

                <Field data-invalid={!!errors.confirmPassword}>
                  <FieldLabel
                    htmlFor="confirmPassword"
                    className={cn(
                      errors.confirmPassword &&
                        "animate-shake text-destructive",
                    )}
                  >
                    Confirm new password
                  </FieldLabel>
                  <div className="relative">
                    <Input
                      id="confirmPassword"
                      type={showConfirm ? "text" : "password"}
                      autoComplete="new-password"
                      className="h-11 pr-11"
                      aria-invalid={!!errors.confirmPassword}
                      disabled={submitDisabled}
                      {...register("confirmPassword")}
                    />
                    <PasswordToggle
                      show={showConfirm}
                      onToggle={() => setShowConfirm((value) => !value)}
                      label={
                        showConfirm
                          ? "Hide confirmation password"
                          : "Show confirmation password"
                      }
                    />
                  </div>
                  <FieldErrorLabel message={errors.confirmPassword?.message} />
                </Field>
              </FieldGroup>
            </CardContent>

            <CardFooter className="flex-col items-stretch gap-3 border-t sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                Active sessions are refreshed after this password change.
              </p>
              <Button
                type="submit"
                disabled={submitDisabled}
                className="h-11 w-full text-sm font-semibold sm:w-auto"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Updating password
                  </>
                ) : success ? (
                  <>
                    <CheckCircle2 className="size-4" />
                    Updated
                  </>
                ) : (
                  <>
                    Change password
                    <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
            </CardFooter>
          </Card>
        </form>
      </Form>
    </TooltipProvider>
  );
}

export default function ChangePasswordPage() {
  return (
    <RequireAuth>
      <main className="relative flex min-h-svh flex-col items-center justify-center gap-8 bg-background px-4 py-16 text-foreground sm:px-6">
        <div className="absolute inset-x-0 top-0 flex items-center justify-end gap-2 p-4 sm:p-6">
          <PaletteSwitcher className="size-10 border border-border/70 bg-card/80 shadow-sm backdrop-blur" />
          <LoginThemeToggle />
        </div>
        <OnboardingSteps current="password" />
        <div className="w-full max-w-xl">
          <ChangePasswordForm />
        </div>
      </main>
    </RequireAuth>
  );
}
