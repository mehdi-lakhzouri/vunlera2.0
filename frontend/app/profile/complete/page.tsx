"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  AlertCircle,
  ArrowRight,
  Camera,
  CheckCircle2,
  CloudUpload,
  FileImage,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

import { cn } from "@/lib/utils";
import { ApiError, resolveAssetUrl } from "@/lib/api/client";
import { profileApi } from "@/lib/api/endpoints";
import { useAuth } from "@/lib/auth/auth-context";
import {
  CHANGE_PASSWORD_PATH,
  DASHBOARD_PATH,
} from "@/lib/auth/onboarding";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { PhoneInput } from "@/components/ui/phone-input";
import { isValidPhoneNumber } from "react-phone-number-input";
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

const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

const schema = z.object({
  firstName: z.string().trim().min(1, "First name is required.").max(100),
  lastName: z.string().trim().min(1, "Last name is required.").max(100),
  displayName: z.string().trim().max(150).optional(),
  // Stored as an E.164 string (e.g. "+21261234567"); optional.
  phone: z
    .string()
    .refine((v) => !v || isValidPhoneNumber(v), "Enter a valid phone number.")
    .optional(),
});

type Values = z.infer<typeof schema>;

const ERROR_MESSAGES: Record<string, string> = {
  VALIDATION_ERROR: "Please review the highlighted fields.",
  AUTH_PASSWORD_CHANGE_REQUIRED:
    "Change your temporary password before completing your profile.",
  USER_NOT_FOUND: "Your account could not be found. Please sign in again.",
  RATE_LIMIT_EXCEEDED: "Too many attempts. Please wait a moment and retry.",
};

function initials(firstName?: string, lastName?: string, email?: string | null) {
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

function ProfileFormSkeleton() {
  return (
    <div className="space-y-6" aria-label="Loading profile">
      <div className="flex gap-4 rounded-3xl border border-dashed bg-muted/30 p-4">
        <Skeleton className="size-20 shrink-0 rounded-2xl" />
        <div className="flex flex-1 flex-col justify-center gap-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-56 max-w-full" />
          <Skeleton className="h-8 w-28" />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </div>
      <Skeleton className="h-16" />
      <Skeleton className="h-16" />
    </div>
  );
}

function CompleteProfileForm() {
  const router = useRouter();
  const { user, refresh } = useAuth();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [avatarError, setAvatarError] = React.useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = React.useState<string | null>(null);
  const [uploading, setUploading] = React.useState(false);
  const [dragging, setDragging] = React.useState(false);
  const [profileLoading, setProfileLoading] = React.useState(true);
  const [previewOpen, setPreviewOpen] = React.useState(false);
  const [success, setSuccess] = React.useState(false);

  const form = useForm<Values>({
    resolver: zodResolver(schema),
    mode: "onSubmit",
    defaultValues: {
      firstName: "",
      lastName: "",
      displayName: "",
      phone: "",
    },
  });

  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = form;

  React.useEffect(() => {
    if (!user) return;
    if (user.mustChangePassword) router.replace(CHANGE_PASSWORD_PATH);
    else if (user.profileCompleted) router.replace(DASHBOARD_PATH);
  }, [user, router]);

  React.useEffect(() => {
    let active = true;
    void profileApi
      .get()
      .then(({ data }) => {
        if (!active) return;
        reset({
          firstName: data.firstName ?? "",
          lastName: data.lastName ?? "",
          displayName: data.displayName ?? "",
          phone: data.phone ?? "",
        });
        setAvatarUrl(data.avatarUrl);
      })
      .catch(() => {
        /* first-time users may have a blank profile; ignore */
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reset]);

  async function uploadAvatar(file: File) {
    setAvatarError(null);
    if (!file.type.startsWith("image/")) {
      setAvatarError("Upload a PNG, JPG, or WEBP image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError("Avatar must be 2 MB or smaller.");
      return;
    }

    setUploading(true);
    try {
      const { data } = await profileApi.uploadAvatar(file);
      setAvatarUrl(data.avatarUrl);
      toast.success("Avatar uploaded.");
    } catch (error) {
      const message =
        error instanceof ApiError ? error.message : "Could not upload avatar.";
      setAvatarError(message);
      toast.error(message);
    } finally {
      setUploading(false);
    }
  }

  function onFileInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (file) void uploadAvatar(file);
    event.target.value = "";
  }

  function onDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void uploadAvatar(file);
  }

  function openFilePicker() {
    if (!uploading) fileInputRef.current?.click();
  }

  async function onSubmit(values: Values) {
    setServerError(null);
    setSuccess(false);
    try {
      const { data } = await profileApi.update({
        firstName: values.firstName,
        lastName: values.lastName,
        displayName: values.displayName || undefined,
        phone: values.phone || undefined,
      });
      await refresh();
      if (data.profileCompleted) {
        setSuccess(true);
        toast.success("Profile completed.");
        router.replace(DASHBOARD_PATH);
      }
    } catch (error) {
      const message =
        error instanceof ApiError
          ? (ERROR_MESSAGES[error.code] ?? error.message)
          : "Something went wrong. Please try again.";
      setServerError(message);
    }
  }

  const firstName = useWatch({ control, name: "firstName" }) ?? "";
  const lastName = useWatch({ control, name: "lastName" }) ?? "";
  const resolvedAvatar = resolveAssetUrl(avatarUrl);
  const hasFieldErrors = Object.keys(errors).length > 0;
  const submitDisabled = isSubmitting || uploading || profileLoading || success;
  const requiredReady =
    !profileLoading && firstName.trim().length > 0 && lastName.trim().length > 0;
  const progressValue = success ? 100 : requiredReady ? 92 : profileLoading ? 58 : 68;

  return (
    <TooltipProvider>
      <Form {...form}>
        <form noValidate onSubmit={handleSubmit(onSubmit)} className="w-full">
          <Card className="animate-fade-in-up bg-card/95 shadow-xl shadow-foreground/5 ring-border/70 backdrop-blur">
            <CardHeader className="gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Badge variant="secondary" className="gap-1.5">
                  <ShieldCheck className="size-3.5" />
                  Account setup
                </Badge>
                <Badge variant={success ? "default" : "outline"}>
                  {success ? "Complete" : "In progress"}
                </Badge>
              </div>

              <div className="space-y-2">
                <CardTitle className="text-2xl font-semibold tracking-tight sm:text-3xl">
                  Complete your profile
                </CardTitle>
                <CardDescription className="max-w-md leading-6">
                  Add the identity details your team will see across the
                  platform.
                </CardDescription>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Label className="text-xs text-muted-foreground">
                    Onboarding progress
                  </Label>
                  <span className="text-xs font-medium text-muted-foreground">
                    {progressValue}%
                  </span>
                </div>
                <Progress value={progressValue} aria-label="Onboarding progress" />
              </div>
            </CardHeader>

            <Separator />

            <CardContent className="space-y-6 pt-1">
              {serverError ? (
                <Alert
                  variant="destructive"
                  className="animate-shake border-destructive/30 bg-destructive/10"
                >
                  <AlertCircle className="size-4" />
                  <AlertTitle>Could not save profile</AlertTitle>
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
                    Fix the labels marked below, then continue.
                  </AlertDescription>
                </Alert>
              ) : success ? (
                <Alert className="border-primary/30 bg-primary/10 text-primary">
                  <CheckCircle2 className="size-4" />
                  <AlertTitle>Profile completed</AlertTitle>
                  <AlertDescription className="text-primary/80">
                    Redirecting you to the dashboard.
                  </AlertDescription>
                </Alert>
              ) : null}

              {profileLoading ? (
                <ProfileFormSkeleton />
              ) : (
                <FieldGroup className="dashboard-enter">
                  <Field data-invalid={!!avatarError}>
                    <FieldLabel
                      className={cn(
                        avatarError && "animate-shake text-destructive",
                      )}
                    >
                      Profile photo
                    </FieldLabel>
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label="Upload profile photo"
                      aria-disabled={uploading}
                      onClick={openFilePicker}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          openFilePicker();
                        }
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={onDrop}
                      className={cn(
                        "group flex min-h-36 w-full cursor-pointer flex-col gap-4 rounded-3xl border border-dashed bg-muted/35 p-4 text-left transition-colors hover:border-foreground/30 hover:bg-muted/55 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none sm:flex-row sm:items-center",
                        dragging && "border-primary bg-primary/5",
                        uploading && "cursor-wait opacity-80",
                        avatarError &&
                          "animate-shake border-destructive/60 bg-destructive/5",
                      )}
                    >
                      <Avatar className="size-20 rounded-2xl after:rounded-2xl">
                        {resolvedAvatar ? (
                          <AvatarImage
                            src={resolvedAvatar}
                            alt="Profile avatar"
                            className="rounded-2xl"
                          />
                        ) : null}
                        <AvatarFallback className="rounded-2xl">
                          {uploading ? (
                            <Loader2 className="size-7 animate-spin" />
                          ) : (
                            initials(firstName, lastName, user?.email)
                          )}
                        </AvatarFallback>
                      </Avatar>

                      <div className="min-w-0 flex-1 space-y-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                            {uploading ? (
                              <>
                                <Loader2 className="size-4 animate-spin" />
                                Uploading image
                              </>
                            ) : (
                              <>
                                <CloudUpload className="size-4" />
                                Profile image
                              </>
                            )}
                            {resolvedAvatar ? (
                              <Badge
                                variant="secondary"
                                className="text-primary"
                              >
                                <CheckCircle2 className="size-3" />
                                Attached
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-1 text-sm text-muted-foreground">
                            PNG, JPG, or WEBP. Max 2 MB.
                          </p>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={uploading}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openFilePicker();
                                }}
                              >
                                <Camera className="size-4" />
                                Upload
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Choose an image file</TooltipContent>
                          </Tooltip>

                          {resolvedAvatar ? (
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setPreviewOpen(true);
                                  }}
                                >
                                  <FileImage className="size-4" />
                                  Preview
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Open photo preview</TooltipContent>
                            </Tooltip>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    <Input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      tabIndex={-1}
                      onChange={onFileInputChange}
                    />
                    <FieldErrorLabel message={avatarError ?? undefined} />
                  </Field>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field data-invalid={!!errors.firstName}>
                      <FieldLabel
                        htmlFor="firstName"
                        className={cn(
                          errors.firstName &&
                            "animate-shake text-destructive",
                        )}
                      >
                        First name
                      </FieldLabel>
                      <Input
                        id="firstName"
                        autoComplete="given-name"
                        className="h-11"
                        aria-invalid={!!errors.firstName}
                        {...register("firstName")}
                      />
                      <FieldErrorLabel message={errors.firstName?.message} />
                    </Field>
                    <Field data-invalid={!!errors.lastName}>
                      <FieldLabel
                        htmlFor="lastName"
                        className={cn(
                          errors.lastName && "animate-shake text-destructive",
                        )}
                      >
                        Last name
                      </FieldLabel>
                      <Input
                        id="lastName"
                        autoComplete="family-name"
                        className="h-11"
                        aria-invalid={!!errors.lastName}
                        {...register("lastName")}
                      />
                      <FieldErrorLabel message={errors.lastName?.message} />
                    </Field>
                  </div>

                  <Field data-invalid={!!errors.displayName}>
                    <FieldLabel
                      htmlFor="displayName"
                      className={cn(
                        errors.displayName && "animate-shake text-destructive",
                      )}
                    >
                      Display name
                    </FieldLabel>
                    <Input
                      id="displayName"
                      placeholder="How teammates should see you"
                      className="h-11"
                      aria-invalid={!!errors.displayName}
                      {...register("displayName")}
                    />
                    <FieldDescription>
                      Optional. Leave blank to use first and last name.
                    </FieldDescription>
                    <FieldErrorLabel message={errors.displayName?.message} />
                  </Field>

                  <Field data-invalid={!!errors.phone}>
                    <FieldLabel
                      htmlFor="phone"
                      className={cn(
                        errors.phone && "animate-shake text-destructive",
                      )}
                    >
                      Phone number
                    </FieldLabel>
                    <Controller
                      control={control}
                      name="phone"
                      render={({ field }) => (
                        <PhoneInput
                          id="phone"
                          international
                          defaultCountry="MA"
                          autoComplete="tel"
                          placeholder="Enter phone number"
                          value={field.value as never}
                          onChange={field.onChange}
                          aria-invalid={!!errors.phone}
                        />
                      )}
                    />
                    <FieldDescription>
                      Optional. Pick your country, then enter your number.
                    </FieldDescription>
                    <FieldErrorLabel message={errors.phone?.message} />
                  </Field>
                </FieldGroup>
              )}
            </CardContent>

            <CardFooter className="flex-col items-stretch gap-3 border-t sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                Your profile details are saved to your account record.
              </p>
              <Button
                type="submit"
                disabled={submitDisabled}
                className="h-11 w-full text-sm font-semibold sm:w-auto"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Saving profile
                  </>
                ) : success ? (
                  <>
                    <CheckCircle2 className="size-4" />
                    Completed
                  </>
                ) : (
                  <>
                    Finish and continue
                    <ArrowRight className="size-4" />
                  </>
                )}
              </Button>
            </CardFooter>
          </Card>
        </form>
      </Form>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Profile photo</DialogTitle>
            <DialogDescription>
              This is the image attached to your account.
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-hidden rounded-3xl border bg-muted">
            {resolvedAvatar ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolvedAvatar}
                alt="Profile photo preview"
                className="aspect-square w-full object-cover"
              />
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}

export default function CompleteProfilePage() {
  return (
    <RequireAuth>
      <main className="relative flex min-h-svh flex-col items-center justify-center gap-8 bg-background px-4 py-16 text-foreground sm:px-6">
        <div className="absolute inset-x-0 top-0 flex items-center justify-end gap-2 p-4 sm:p-6">
          <PaletteSwitcher className="size-10 border border-border/70 bg-card/80 shadow-sm backdrop-blur" />
          <LoginThemeToggle />
        </div>
        <OnboardingSteps current="profile" />
        <div className="w-full max-w-xl">
          <CompleteProfileForm />
        </div>
      </main>
    </RequireAuth>
  );
}
