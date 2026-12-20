"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { QRCodeSVG } from "qrcode.react";
import { z } from "zod";

import { RecoveryCodes } from "@/components/auth/recovery-codes";
import {
  CodeField,
  FormAlert,
  PasswordField,
  showErrors,
  SubmitButton,
} from "@/components/forms/fields";
import { FieldGroup } from "@/components/ui/field";
import { useConfirmTotp, useEnableTotp } from "@/lib/api/account";

interface Enrolment {
  totpURI: string;
  backupCodes: string[];
}

/**
 * Password, QR code and first code, then the recovery codes. `onDone` comes last:
 * refreshing the session earlier could leave the page before they are saved.
 */
export function TotpSetup({ onDone }: { onDone: () => void }) {
  const [enrolment, setEnrolment] = React.useState<Enrolment>();
  const [confirmed, setConfirmed] = React.useState(false);

  if (!enrolment) return <PasswordStep onEnabled={setEnrolment} />;
  if (!confirmed) {
    return (
      <ConfirmStep
        totpURI={enrolment.totpURI}
        onConfirmed={() => setConfirmed(true)}
      />
    );
  }
  return <RecoveryCodes codes={enrolment.backupCodes} onSaved={onDone} />;
}

const passwordSchema = z.object({
  password: z.string().min(1, "Enter your password."),
});

function PasswordStep({
  onEnabled,
}: {
  onEnabled: (enrolment: Enrolment) => void;
}) {
  const enable = useEnableTotp();
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(passwordSchema),
    defaultValues: { password: "" },
  });

  const submit = handleSubmit(async ({ password }) => {
    try {
      const { totpURI, backupCodes } = await enable.mutateAsync(password);
      onEnabled({ totpURI, backupCodes });
    } catch (error) {
      showErrors(error, setError);
    }
  });

  return (
    <form noValidate onSubmit={submit}>
      <FieldGroup>
        <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
        <PasswordField
          control={control}
          name="password"
          label="Current password"
          autoComplete="current-password"
          autoFocus
        />
        <SubmitButton pending={isSubmitting} className="h-10 w-full">
          Continue
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}

const codeSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Enter the 6 digits of your app."),
});

function ConfirmStep({
  totpURI,
  onConfirmed,
}: {
  totpURI: string;
  onConfirmed: () => void;
}) {
  const confirm = useConfirmTotp();
  const secret = new URL(totpURI).searchParams.get("secret") ?? "";
  const {
    control,
    handleSubmit,
    setError,
    resetField,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(codeSchema),
    defaultValues: { code: "" },
  });

  const submit = handleSubmit(async ({ code }) => {
    try {
      await confirm.mutateAsync(code);
      onConfirmed();
    } catch (error) {
      resetField("code");
      showErrors(error, setError);
    }
  });

  return (
    <form noValidate onSubmit={submit}>
      <FieldGroup>
        <p className="text-sm text-muted-foreground">
          Scan this code with your authenticator app, then enter the 6 digits it
          shows.
        </p>
        {/* White in both themes: many cameras fail on an inverted code. */}
        <div className="mx-auto rounded-2xl border bg-white p-4">
          <QRCodeSVG
            value={totpURI}
            size={176}
            title="QR code for your authenticator app"
          />
        </div>
        <details className="text-center text-xs text-muted-foreground">
          <summary className="cursor-pointer rounded-md underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/30">
            Can&apos;t scan it? Enter the key by hand
          </summary>
          <code className="mt-2 block rounded-xl bg-muted p-3 text-sm break-all text-foreground select-all">
            {secret}
          </code>
        </details>
        <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
        <CodeField
          control={control}
          name="code"
          label="First code"
          autoFocus
          onComplete={() => void submit()}
        />
        <SubmitButton pending={isSubmitting} className="h-10 w-full">
          Turn on
        </SubmitButton>
      </FieldGroup>
    </form>
  );
}
