"use client";

import * as React from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { KeyRound, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { z } from "zod";

import {
  CodeField,
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
} from "@/components/forms/fields";
import { InfoTip } from "@/components/shared/info-tip";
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

const schema = z
  .object({
    method: z.enum(["password", "code"]),
    password: z.string(),
    code: z.string(),
  })
  .superRefine(({ method, password, code }, context) => {
    if (method === "password" && !password) {
      context.addIssue({
        code: "custom",
        path: ["password"],
        message: "Enter your password.",
      });
    } else if (method === "code" && !/^\d{6}$/.test(code)) {
      context.addIssue({
        code: "custom",
        path: ["code"],
        message: "Enter the 6 digits of your app.",
      });
    }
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
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-primary" aria-hidden="true" />
            <DialogTitle>Confirm it&apos;s you</DialogTitle>
            <InfoTip label="Why confirm?">
              Permanent deletions, roles and sign-in methods are protected, in
              case someone else finds your session open. One confirmation is
              enough for 15 minutes.
            </InfoTip>
          </div>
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
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { method: "password", password: "", code: "" },
  });
  const { control, setError, clearErrors, setValue, formState } = form;
  const method = useWatch({ control, name: "method" });
  const hasPasskey = !!security?.passkeys.length;
  const hasApp = !!security?.totpEnabled;
  // Without an authenticator app, the passkey is the only complete proof.
  const passwordAllowed = !hasPasskey || hasApp;

  const attempt = async (proof: () => Promise<unknown>) => {
    clearErrors();
    try {
      await proof();
      onClose(true);
    } catch (error) {
      // A code works only once: the next one starts from an empty field.
      setValue("code", "");
      showErrors(error, setError, ["password", "code"]);
    }
  };

  const submit = form.handleSubmit(({ method, password, code }) =>
    attempt(() =>
      reauthenticate(method === "password" ? { password } : { code }),
    ),
  );

  const switchTo = (next: "password" | "code") => {
    clearErrors();
    setValue("method", next);
  };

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
        {!passwordAllowed ? null : method === "password" ? (
          <PasswordField
            control={control}
            name="password"
            icon={Lock}
            label="Password"
            info={
              <InfoTip label="About the password">
                The one you use to sign in to this account.
              </InfoTip>
            }
            action={
              hasApp ? (
                <SwitchButton onClick={() => switchTo("code")}>
                  Use a code instead
                </SwitchButton>
              ) : null
            }
            autoComplete="current-password"
            autoFocus
          />
        ) : (
          <CodeField
            control={control}
            name="code"
            icon={Smartphone}
            label="Authenticator code"
            info={
              <InfoTip label="About the code">
                The 6 digits that your authenticator app shows for this account.
                Each code works only once: wait for a new one if you have just
                signed in.
              </InfoTip>
            }
            action={
              <SwitchButton onClick={() => switchTo("password")}>
                Use the password instead
              </SwitchButton>
            }
            autoFocus
            onComplete={() => void submit()}
          />
        )}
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

const SwitchButton = (props: React.ComponentProps<typeof Button>) => (
  <Button
    type="button"
    variant="link"
    size="xs"
    className="h-auto px-0"
    {...props}
  />
);
