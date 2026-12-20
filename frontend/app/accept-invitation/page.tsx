"use client";

import * as React from "react";
import Link from "next/link";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2, MailWarning } from "lucide-react";
import { z } from "zod";

import {
  AuthResult,
  AuthShell,
  BackToSignIn,
} from "@/components/auth/auth-shell";
import { PasswordStrength } from "@/components/auth/password-strength";
import { ApiUnreachable, FullScreenLoader } from "@/components/auth/session-guard";
import {
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields";
import { RoleBadge } from "@/components/shared/badges";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { useLinkParams } from "@/hooks/use-link-params";
import { errorMessage, isApiError } from "@/lib/api/errors";
import { useAcceptInvitation, useInvitationPreview } from "@/lib/api/invitations";
import type { InvitationPreview } from "@/lib/api/models";
import { formatDateTime } from "@/lib/utils";
import { passwordPairSchema, personNameSchema } from "@/lib/validation";

const schema = passwordPairSchema.and(
  z.object({
    firstName: personNameSchema("First name"),
    lastName: personNameSchema("Last name"),
  }),
);

export default function AcceptInvitationPage() {
  const link = useLinkParams("token");
  const preview = useInvitationPreview(link?.token ?? null);
  const [accepted, setAccepted] = React.useState<{ mfaRequired: boolean }>();

  if (accepted) {
    return (
      <AuthShell title="Welcome aboard" description="Your account is ready.">
        <AuthResult icon={CheckCircle2}>
          <p>
            Sign in with your new password.
            {accepted.mfaRequired
              ? " Your role needs a second factor: you will set it up right after."
              : null}
          </p>
          <Button asChild>
            <Link href="/login">Continue to sign in</Link>
          </Button>
        </AuthResult>
      </AuthShell>
    );
  }

  if (isApiError(preview.error, "NETWORK_ERROR")) {
    return <ApiUnreachable onRetry={() => void preview.refetch()} />;
  }

  if (preview.error || (link && !link.token)) {
    return (
      <AuthShell title="Invitation unavailable" footer={<BackToSignIn />}>
        <AuthResult icon={MailWarning} tone="destructive">
          <p>
            {preview.error
              ? errorMessage(preview.error)
              : "Open the link of your invitation email again."}
          </p>
          <p>Ask the person who invited you for a new link if you need one.</p>
        </AuthResult>
      </AuthShell>
    );
  }

  if (!link?.token || !preview.data) return <FullScreenLoader />;

  return (
    <AuthShell
      title="Join Vunlera"
      description={`${preview.data.invitedByName} invited you. Create your account to accept.`}
      footer={<BackToSignIn />}
    >
      <InvitationSummary invitation={preview.data} />
      <AcceptForm token={link.token} onAccepted={setAccepted} />
    </AuthShell>
  );
}

function InvitationSummary({ invitation }: { invitation: InvitationPreview }) {
  return (
    <dl className="mb-6 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-2xl border bg-muted/30 p-4 text-sm">
      <dt className="text-muted-foreground">Account</dt>
      <dd className="truncate text-right font-medium">{invitation.email}</dd>
      <dt className="text-muted-foreground">Role</dt>
      <dd className="text-right">
        <RoleBadge role={invitation.role} />
      </dd>
      {invitation.projectName ? (
        <>
          <dt className="text-muted-foreground">Project</dt>
          <dd className="truncate text-right font-medium">
            {invitation.projectName}
          </dd>
        </>
      ) : null}
      <dt className="text-muted-foreground">Expires</dt>
      <dd className="text-right">{formatDateTime(invitation.expiresAt)}</dd>
    </dl>
  );
}

function AcceptForm({
  token,
  onAccepted,
}: {
  token: string;
  onAccepted: (result: { mfaRequired: boolean }) => void;
}) {
  const accept = useAcceptInvitation();
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      firstName: "",
      lastName: "",
      newPassword: "",
      confirmPassword: "",
    },
  });
  const newPassword = useWatch({ control, name: "newPassword" });

  const submit = handleSubmit(async (values) => {
    try {
      onAccepted(
        await accept.mutateAsync({
          token,
          firstName: values.firstName,
          lastName: values.lastName,
          password: values.newPassword,
        }),
      );
    } catch (error) {
      showErrors(error, setError, ["firstName", "lastName"]);
    }
  });

  return (
    <form noValidate onSubmit={submit}>
      <FieldGroup>
        <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
        <div className="grid gap-5 sm:grid-cols-2 sm:gap-3">
          <TextField
            control={control}
            name="firstName"
            label="First name"
            autoComplete="given-name"
            autoFocus
          />
          <TextField
            control={control}
            name="lastName"
            label="Last name"
            autoComplete="family-name"
          />
        </div>
        <PasswordField
          control={control}
          name="newPassword"
          label="Password"
          autoComplete="new-password"
        />
        <PasswordStrength value={newPassword} />
        <PasswordField
          control={control}
          name="confirmPassword"
          label="Confirm password"
          autoComplete="new-password"
        />
        <SubmitButton
          pending={isSubmitting}
          className="h-11 w-full font-semibold"
        >
          Create account
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}
