"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound } from "lucide-react";
import { z } from "zod";

import {
  CodeField,
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
} from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { Spinner } from "@/components/ui/spinner";
import { reauthenticate, useAccountSecurity } from "@/lib/api/account";
import { signIn } from "@/lib/auth/auth-client";

const schema = z.object({
  password: z.string().min(1, "Enter your password."),
  code: z.union([
    z.literal(""),
    z.string().regex(/^\d{6}$/, "Enter the 6 digits of your app."),
  ]),
});

/** Critical actions need an identity proven less than 15 minutes ago. */
export function ReauthenticationDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: (confirmed: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Confirm it&apos;s you</DialogTitle>
          <DialogDescription>
            This action needs a recent proof of your identity.
          </DialogDescription>
        </DialogHeader>
        <ReauthenticationForm onClose={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function ReauthenticationForm({
  onClose,
}: {
  onClose: (confirmed: boolean) => void;
}) {
  const { data: security, isPending } = useAccountSecurity();
  const form = useForm({
    resolver: zodResolver(schema),
    defaultValues: { password: "", code: "" },
  });
  const { control, setError, clearErrors, formState } = form;
  const hasPasskey = !!security?.passkeys.length;
  // Without an authenticator app, the passkey is the only complete proof.
  const passwordAllowed = !hasPasskey || security.totpEnabled;

  const attempt = async (proof: () => Promise<unknown>) => {
    clearErrors();
    try {
      await proof();
      onClose(true);
    } catch (error) {
      showErrors(error, setError, ["password", "code"]);
    }
  };

  const submit = form.handleSubmit(({ password, code }) =>
    security?.totpEnabled && !code
      ? setError("code", { message: "Enter the 6 digits of your app." })
      : attempt(() => reauthenticate({ password, code: code || undefined })),
  );

  if (isPending) {
    return <Spinner className="mx-auto my-8 size-5 text-muted-foreground" />;
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        // Portals bubble through React: the form behind must not be submitted.
        event.stopPropagation();
        void submit(event);
      }}
      className="space-y-5"
    >
      <FieldGroup>
        <FormAlert key={formState.submitCount}>
          {formState.errors.root?.message}
        </FormAlert>
        {passwordAllowed ? (
          <PasswordField
            control={control}
            name="password"
            label="Password"
            autoComplete="current-password"
            autoFocus
          />
        ) : null}
        {security?.totpEnabled ? (
          <CodeField
            control={control}
            name="code"
            label="Authenticator code"
            description="Use a new code: each one works only once."
          />
        ) : null}
        {hasPasskey ? (
          <Button
            type="button"
            variant={passwordAllowed ? "outline" : "default"}
            className="h-10"
            onClick={() => void attempt(signIn.passkey)}
          >
            <KeyRound className="size-4" /> Use a passkey
          </Button>
        ) : null}
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => onClose(false)}>
          Cancel
        </Button>
        {passwordAllowed ? (
          <SubmitButton pending={formState.isSubmitting}>Confirm</SubmitButton>
        ) : null}
      </DialogFooter>
    </form>
  );
}
