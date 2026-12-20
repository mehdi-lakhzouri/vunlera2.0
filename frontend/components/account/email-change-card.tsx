"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Mail, MailCheck } from "lucide-react";
import { z } from "zod";

import { AuthResult } from "@/components/auth/auth-shell";
import {
  FormAlert,
  showErrors,
  SubmitButton,
  TextField,
} from "@/components/forms/fields";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import { useChangeEmail } from "@/lib/api/account";
import { emailSchema } from "@/lib/validation";

export function EmailChangeCard({ currentEmail }: { currentEmail: string }) {
  const [open, setOpen] = React.useState(false);

  return (
    <Card className="enter-up">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Mail className="size-4" /> Email address
        </CardTitle>
        <CardDescription>
          A change is approved from your current address, then confirmed from the
          new one.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 truncate text-sm font-medium">{currentEmail}</p>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="outline">Change email</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Change email address</DialogTitle>
              <DialogDescription>
                You keep signing in with {currentEmail} until both links are
                opened.
              </DialogDescription>
            </DialogHeader>
            <ChangeForm
              currentEmail={currentEmail}
              onClose={() => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

function ChangeForm({
  currentEmail,
  onClose,
}: {
  currentEmail: string;
  onClose: () => void;
}) {
  const change = useChangeEmail();
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, submitCount },
  } = useForm({
    resolver: zodResolver(
      z.object({
        newEmail: emailSchema.refine(
          (value) => value.toLowerCase() !== currentEmail.toLowerCase(),
          "This is already your address.",
        ),
      }),
    ),
    defaultValues: { newEmail: "" },
  });

  const submit = handleSubmit(async ({ newEmail }) => {
    try {
      await change.mutateAsync(newEmail);
    } catch (error) {
      showErrors(error, setError);
    }
  });

  if (change.isSuccess) {
    return (
      <>
        <AuthResult icon={MailCheck}>
          <p>
            Open the link sent to{" "}
            <span className="font-medium text-foreground">{currentEmail}</span>{" "}
            to approve the change. A second link will then reach the new address.
            Both work for 24 hours.
          </p>
        </AuthResult>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-5">
      <FieldGroup>
        <FormAlert key={submitCount}>{errors.root?.message}</FormAlert>
        <TextField
          control={control}
          name="newEmail"
          label="New email address"
          type="email"
          autoComplete="email"
          autoFocus
          placeholder="you@company.com"
        />
      </FieldGroup>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <SubmitButton pending={isSubmitting}>Send the link</SubmitButton>
      </DialogFooter>
    </form>
  );
}
