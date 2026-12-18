"use client";

import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LockKeyhole,
  Mail,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { ApiError, resolveAssetUrl, setAccessToken } from "@/lib/api/client";
import { authApi, profileApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth/auth-context";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { EmailChangeCard } from "@/components/profile/email-change-card";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const profileSchema = z.object({
  firstName: z.string().min(1, "First name is required.").max(100),
  lastName: z.string().min(1, "Last name is required.").max(100),
  displayName: z.string().max(150).optional().or(z.literal("")),
  phone: z
    .string()
    .max(30)
    .regex(/^\+?[0-9\s\-()]{7,20}$/, "Enter a valid phone number.")
    .optional()
    .or(z.literal("")),
});

const PASSWORD_POLICY =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

const passwordSchema = z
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
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password different from the current one.",
  });

type ProfileValues = z.infer<typeof profileSchema>;
type PasswordValues = z.infer<typeof passwordSchema>;
type PasswordField = "currentPassword" | "newPassword" | "confirmPassword";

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

const ERROR_MESSAGES: Record<string, string> = {
  AUTH_INVALID_CURRENT_PASSWORD: "The current password is incorrect.",
  AUTH_PASSWORD_REUSED: "The new password must differ from the current one.",
  RATE_LIMIT_EXCEEDED: "Too many attempts. Please wait a moment and retry.",
};

function PasswordToggle({
  visible,
  onToggle,
  label,
}: {
  visible: boolean;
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
          {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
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

function initialsFromUser(
  profile: { firstName?: string | null; lastName?: string | null } | null | undefined,
  email?: string | null,
) {
  const fromProfile = `${profile?.firstName?.trim()[0] ?? ""}${
    profile?.lastName?.trim()[0] ?? ""
  }`;
  if (fromProfile) return fromProfile.toUpperCase();
  return (email?.split("@")[0]?.slice(0, 2) || "?").toUpperCase();
}

export default function ProfilePage() {
  const { user, refresh } = useAuth();
  const [loading, setLoading] = React.useState(true);
  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [passwordError, setPasswordError] = React.useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = React.useState(false);
  const [visiblePasswords, setVisiblePasswords] = React.useState<
    Record<PasswordField, boolean>
  >({
    currentPassword: false,
    newPassword: false,
    confirmPassword: false,
  });
  const fileRef = React.useRef<HTMLInputElement>(null);

  const profileForm = useForm<ProfileValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      firstName: "",
      lastName: "",
      displayName: "",
      phone: "",
    },
  });

  const passwordForm = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    mode: "onSubmit",
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isDirty },
  } = profileForm;

  const {
    control: passwordControl,
    register: registerPassword,
    handleSubmit: handlePasswordSubmit,
    reset: resetPassword,
    formState: {
      errors: passwordErrors,
      isSubmitting: passwordSubmitting,
      isDirty: passwordDirty,
    },
  } = passwordForm;

  React.useEffect(() => {
    let active = true;
    profileApi
      .get()
      .then(({ data }) => {
        if (!active) return;
        reset({
          firstName: data.firstName,
          lastName: data.lastName,
          displayName: data.displayName ?? "",
          phone: data.phone ?? "",
        });
        setAvatarUrl(data.avatarUrl);
      })
      .catch(() => toast.error("Could not load your profile."))
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [reset]);

  async function onSubmit(values: ProfileValues) {
    try {
      await profileApi.update({
        firstName: values.firstName,
        lastName: values.lastName,
        displayName: values.displayName || undefined,
        phone: values.phone || undefined,
      });
      toast.success("Profile updated.");
      reset(values);
      void refresh();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Could not update profile.",
      );
    }
  }

  async function onPasswordSubmit(values: PasswordValues) {
    setPasswordError(null);
    setPasswordSuccess(false);
    try {
      const { data } = await authApi.changePassword(values);
      setAccessToken(data.accessToken);
      await refresh();
      resetPassword();
      setPasswordSuccess(true);
      toast.success("Password changed.");
    } catch (error) {
      const message =
        error instanceof ApiError
          ? (ERROR_MESSAGES[error.code] ?? error.message)
          : "Could not change password.";
      setPasswordError(message);
      toast.error(message);
    }
  }

  async function onAvatarChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const { data } = await profileApi.uploadAvatar(file);
      setAvatarUrl(data.avatarUrl);
      toast.success("Avatar updated.");
      void refresh();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Could not upload avatar.",
      );
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  function togglePassword(field: PasswordField) {
    setVisiblePasswords((current) => ({
      ...current,
      [field]: !current[field],
    }));
  }

  const newPassword = useWatch({ control: passwordControl, name: "newPassword" }) ?? "";
  const metRequirements = PASSWORD_REQUIREMENTS.filter((requirement) =>
    requirement.test(newPassword),
  );
  const strengthValue = Math.round(
    (metRequirements.length / PASSWORD_REQUIREMENTS.length) * 100,
  );
  const strengthLabel =
    strengthValue >= 100 ? "Strong" : strengthValue >= 60 ? "Good" : "Weak";

  const initials = initialsFromUser(user?.profile, user?.email);
  const resolvedAvatar = resolveAssetUrl(avatarUrl);
  const displayName =
    user?.profile?.displayName ||
    [user?.profile?.firstName, user?.profile?.lastName]
      .filter(Boolean)
      .join(" ") ||
    user?.email ||
    "Account";

  return (
    <TooltipProvider>
      <div className="mx-auto max-w-6xl space-y-6 dashboard-enter">
        <div className="enter-up flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">My profile</h1>
            <p className="mt-0.5 text-sm text-muted-foreground">
              Manage your identity, contact details, and account security.
            </p>
          </div>
          <Badge variant="secondary" className="w-fit gap-1.5">
            <ShieldCheck className="size-3.5" />
            Secure account
          </Badge>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_390px]">
          <div className="dashboard-enter enter-left space-y-6">
            <Card className="enter-up overflow-hidden">
              <CardHeader>
                <CardTitle>Account</CardTitle>
                <CardDescription>
                  Your sign-in identity is managed by an administrator.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <div className="relative">
                  <Avatar className="size-20 ring-1 ring-border">
                    {resolvedAvatar ? (
                      <AvatarImage src={resolvedAvatar} alt="Avatar" />
                    ) : null}
                    <AvatarFallback className="bg-primary/10 text-lg font-semibold text-primary">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        disabled={uploading}
                        aria-label="Change avatar"
                        className="absolute -right-1 -bottom-1 flex size-7 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none disabled:opacity-60"
                      >
                        {uploading ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Camera className="size-3.5" />
                        )}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent>Upload avatar</TooltipContent>
                  </Tooltip>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={onAvatarChange}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <p className="truncate text-base font-medium">{displayName}</p>
                    <div className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                      <Mail className="size-4" />
                      <span className="truncate">{user?.email ?? "-"}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Shield className="size-4 text-muted-foreground" />
                    <Badge variant="outline" className="capitalize">
                      {user?.role?.toLowerCase() ?? "-"}
                    </Badge>
                    <Badge variant="secondary" className="capitalize">
                      {user?.status?.toLowerCase() ?? "-"}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    JPEG, PNG, or WebP. Up to 2 MB.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Form {...profileForm}>
              <form onSubmit={handleSubmit(onSubmit)} className="enter-up">
                <Card>
                  <CardHeader>
                    <CardTitle>Profile details</CardTitle>
                    <CardDescription>
                      Update your personal information.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    {loading ? (
                      <div className="space-y-4">
                        <Skeleton className="h-11 w-full" />
                        <Skeleton className="h-11 w-full" />
                        <Skeleton className="h-11 w-full" />
                      </div>
                    ) : (
                      <FieldGroup>
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field data-invalid={!!errors.firstName}>
                            <FieldLabel htmlFor="firstName">
                              First name
                            </FieldLabel>
                            <Input
                              id="firstName"
                              className="h-10"
                              aria-invalid={!!errors.firstName}
                              {...register("firstName")}
                            />
                            <FieldErrorLabel message={errors.firstName?.message} />
                          </Field>
                          <Field data-invalid={!!errors.lastName}>
                            <FieldLabel htmlFor="lastName">Last name</FieldLabel>
                            <Input
                              id="lastName"
                              className="h-10"
                              aria-invalid={!!errors.lastName}
                              {...register("lastName")}
                            />
                            <FieldErrorLabel message={errors.lastName?.message} />
                          </Field>
                        </div>
                        <Field>
                          <FieldLabel htmlFor="displayName">
                            Display name
                          </FieldLabel>
                          <Input
                            id="displayName"
                            className="h-10"
                            {...register("displayName")}
                          />
                          <FieldDescription>Shown to other members.</FieldDescription>
                        </Field>
                        <Field data-invalid={!!errors.phone}>
                          <FieldLabel htmlFor="phone">Phone</FieldLabel>
                          <Input
                            id="phone"
                            className="h-10"
                            placeholder="+216..."
                            aria-invalid={!!errors.phone}
                            {...register("phone")}
                          />
                          <FieldErrorLabel message={errors.phone?.message} />
                        </Field>
                      </FieldGroup>
                    )}
                  </CardContent>
                  <Separator />
                  <CardFooter className="justify-end pt-4">
                    <Button
                      type="submit"
                      disabled={loading || isSubmitting || !isDirty}
                    >
                      {isSubmitting ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          Saving
                        </>
                      ) : (
                        "Save changes"
                      )}
                    </Button>
                  </CardFooter>
                </Card>
              </form>
            </Form>

            <EmailChangeCard currentEmail={user?.email ?? "-"} />
          </div>

          <aside className="dashboard-enter enter-right lg:sticky lg:top-6">
            <Form {...passwordForm}>
              <form onSubmit={handlePasswordSubmit(onPasswordSubmit)}>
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
                  <CardContent className="space-y-5">
                    {passwordError ? (
                      <Alert
                        variant="destructive"
                        className="animate-shake border-destructive/30 bg-destructive/10"
                      >
                        <AlertCircle className="size-4" />
                        <AlertTitle>Password not changed</AlertTitle>
                        <AlertDescription>{passwordError}</AlertDescription>
                      </Alert>
                    ) : passwordSuccess ? (
                      <Alert className="border-primary/30 bg-primary/10 text-primary">
                        <CheckCircle2 className="size-4" />
                        <AlertTitle>Password changed</AlertTitle>
                        <AlertDescription className="text-primary/80">
                          Your active session has been refreshed.
                        </AlertDescription>
                      </Alert>
                    ) : null}

                    <FieldGroup>
                      <Field data-invalid={!!passwordErrors.currentPassword}>
                        <FieldLabel htmlFor="currentPassword">
                          Current password
                        </FieldLabel>
                        <div className="relative">
                          <Input
                            id="currentPassword"
                            type={
                              visiblePasswords.currentPassword
                                ? "text"
                                : "password"
                            }
                            autoComplete="current-password"
                            className="h-10 pr-11"
                            aria-invalid={!!passwordErrors.currentPassword}
                            {...registerPassword("currentPassword")}
                          />
                          <PasswordToggle
                            visible={visiblePasswords.currentPassword}
                            onToggle={() => togglePassword("currentPassword")}
                            label={
                              visiblePasswords.currentPassword
                                ? "Hide current password"
                                : "Show current password"
                            }
                          />
                        </div>
                        <FieldErrorLabel
                          message={passwordErrors.currentPassword?.message}
                        />
                      </Field>

                      <Field data-invalid={!!passwordErrors.newPassword}>
                        <FieldLabel htmlFor="newPassword">
                          New password
                        </FieldLabel>
                        <div className="relative">
                          <Input
                            id="newPassword"
                            type={
                              visiblePasswords.newPassword ? "text" : "password"
                            }
                            autoComplete="new-password"
                            className="h-10 pr-11"
                            aria-invalid={!!passwordErrors.newPassword}
                            {...registerPassword("newPassword")}
                          />
                          <PasswordToggle
                            visible={visiblePasswords.newPassword}
                            onToggle={() => togglePassword("newPassword")}
                            label={
                              visiblePasswords.newPassword
                                ? "Hide new password"
                                : "Show new password"
                            }
                          />
                        </div>
                        <FieldErrorLabel
                          message={passwordErrors.newPassword?.message}
                        />
                      </Field>

                      <div className="rounded-3xl border bg-muted/25 p-3">
                        <div className="mb-2 flex items-center justify-between gap-3">
                          <Label className="text-xs text-muted-foreground">
                            Password strength
                          </Label>
                          <span
                            className={cn(
                              "text-xs font-medium",
                              strengthValue >= 100
                                ? "text-primary"
                                : strengthValue >= 60
                                  ? "text-foreground"
                                  : "text-destructive",
                            )}
                          >
                            {newPassword ? strengthLabel : "Not started"}
                          </span>
                        </div>
                        <Progress
                          value={strengthValue}
                          aria-label="Password strength"
                        />
                        <div className="mt-3 grid gap-2">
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

                      <Field data-invalid={!!passwordErrors.confirmPassword}>
                        <FieldLabel htmlFor="confirmPassword">
                          Confirm new password
                        </FieldLabel>
                        <div className="relative">
                          <Input
                            id="confirmPassword"
                            type={
                              visiblePasswords.confirmPassword
                                ? "text"
                                : "password"
                            }
                            autoComplete="new-password"
                            className="h-10 pr-11"
                            aria-invalid={!!passwordErrors.confirmPassword}
                            {...registerPassword("confirmPassword")}
                          />
                          <PasswordToggle
                            visible={visiblePasswords.confirmPassword}
                            onToggle={() => togglePassword("confirmPassword")}
                            label={
                              visiblePasswords.confirmPassword
                                ? "Hide confirmation password"
                                : "Show confirmation password"
                            }
                          />
                        </div>
                        <FieldErrorLabel
                          message={passwordErrors.confirmPassword?.message}
                        />
                      </Field>
                    </FieldGroup>
                  </CardContent>
                  <Separator />
                  <CardFooter className="flex-col items-stretch gap-3 pt-4">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <KeyRound className="size-3.5" />
                      Active sessions are refreshed after a valid change.
                    </div>
                    <Button
                      type="submit"
                      disabled={passwordSubmitting || !passwordDirty}
                      className="h-10 w-full"
                    >
                      {passwordSubmitting ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          Updating password
                        </>
                      ) : (
                        "Update password"
                      )}
                    </Button>
                  </CardFooter>
                </Card>
              </form>
            </Form>
          </aside>
        </div>
      </div>
    </TooltipProvider>
  );
}
