"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Clock, Mail, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { z } from "zod";

import { EmailChangeCard } from "@/components/account/email-change-card";
import { PasswordCard } from "@/components/account/password-card";
import {
  FormAlert,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields";
import { PhoneField, phoneSchema } from "@/components/forms/phone-field";
import { UserAvatar } from "@/components/layout/user-menu";
import { RoleBadge } from "@/components/shared/badges";
import { LoadError } from "@/components/shared/load-error";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { FieldGroup } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useProfile, useUpdateProfile } from "@/lib/api/account";
import type { Profile } from "@/lib/api/models";
import { formatDateTime } from "@/lib/utils";
import { personNameSchema } from "@/lib/validation";

export default function ProfilePage() {
  const { data: profile, error, refetch } = useProfile();

  return (
    <div className="dashboard-enter mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="My profile"
        description="Manage your identity, contact details, and password."
      />

      {error && !profile ? (
        <LoadError error={error} onRetry={() => void refetch()} />
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_390px]">
          <div className="dashboard-enter enter-left space-y-6">
            {profile ? (
              <>
                <AccountCard profile={profile} />
                <DetailsForm profile={profile} />
                <EmailChangeCard currentEmail={profile.email} />
              </>
            ) : (
              <div className="space-y-6" aria-busy="true">
                <Skeleton className="h-44 rounded-3xl" />
                <Skeleton className="h-72 rounded-3xl" />
              </div>
            )}
          </div>
          <aside className="enter-right lg:sticky lg:top-20">
            <PasswordCard />
          </aside>
        </div>
      )}
    </div>
  );
}

function AccountCard({ profile }: { profile: Profile }) {
  return (
    <Card className="enter-up">
      <CardHeader>
        <CardTitle>Account</CardTitle>
        <CardDescription>
          Your role is managed by an administrator.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5 sm:flex-row sm:items-center">
        <UserAvatar
          name={profile.name}
          className="size-20 rounded-full after:rounded-full *:data-[slot=avatar-fallback]:bg-primary/10 *:data-[slot=avatar-fallback]:text-lg *:data-[slot=avatar-fallback]:text-primary"
        />
        <div className="min-w-0 flex-1 space-y-2 text-sm text-muted-foreground">
          <p className="truncate text-base font-medium text-foreground">
            {profile.name}
          </p>
          <p className="flex items-center gap-2">
            <Mail className="size-4 shrink-0" />
            <span className="truncate">{profile.email}</span>
          </p>
          {profile.lastLoginAt ? (
            <p className="flex items-center gap-2">
              <Clock className="size-4 shrink-0" />
              Last sign-in {formatDateTime(profile.lastLoginAt)}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <RoleBadge role={profile.role} />
            <Badge asChild variant={profile.mfaEnabled ? "secondary" : "outline"}>
              <Link href="/settings?tab=security">
                {profile.mfaEnabled ? <ShieldCheck /> : <ShieldAlert />}
                {profile.mfaEnabled ? "Two factors on" : "Two factors off"}
              </Link>
            </Badge>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

const schema = z.object({
  firstName: personNameSchema("First name"),
  lastName: personNameSchema("Last name"),
  phone: phoneSchema,
});

function DetailsForm({ profile }: { profile: Profile }) {
  const update = useUpdateProfile();
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty, submitCount },
  } = useForm({
    resolver: zodResolver(schema),
    values: {
      firstName: profile.firstName ?? "",
      lastName: profile.lastName ?? "",
      phone: profile.phone ?? "",
    },
  });

  const submit = handleSubmit(async ({ phone, ...names }) => {
    try {
      await update.mutateAsync({ ...names, phone: phone || null });
    } catch (error) {
      showErrors(error, setError, ["firstName", "lastName", "phone"]);
    }
  });

  return (
    <form noValidate onSubmit={submit} className="enter-up">
      <Card>
        <CardHeader>
          <CardTitle>Profile details</CardTitle>
          <CardDescription>Update your personal information.</CardDescription>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
            <div className="grid gap-5 sm:grid-cols-2 sm:gap-4">
              <TextField
                control={control}
                name="firstName"
                label="First name"
                autoComplete="given-name"
              />
              <TextField
                control={control}
                name="lastName"
                label="Last name"
                autoComplete="family-name"
              />
            </div>
            <PhoneField control={control} name="phone" label="Phone (optional)" />
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end border-t pt-4">
          <SubmitButton pending={isSubmitting} disabled={!isDirty}>
            Save changes
          </SubmitButton>
        </CardFooter>
      </Card>
    </form>
  );
}
