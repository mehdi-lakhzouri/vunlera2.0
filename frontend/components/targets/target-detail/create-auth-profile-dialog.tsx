"use client";

import * as React from "react";
import { ShieldPlus } from "lucide-react";

import type { AuthProfileConfigInput } from "@/lib/scanning/types";
import { PendingAction } from "@/components/scanning/pending-action";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  AuthProfileConfigForm,
  DEFAULT_AUTH_PROFILE_CONFIG,
  FieldLabel,
  validateAuthProfileConfigInput,
} from "./auth-profile-config-form";

export function CreateAuthProfileDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Mounted only while open, so each open gets fresh field state — no reset effect. */}
      {open && <CreateAuthProfileForm />}
    </Dialog>
  );
}

function CreateAuthProfileForm() {
  const [name, setName] = React.useState("");
  const [config, setConfig] = React.useState<AuthProfileConfigInput>(
    DEFAULT_AUTH_PROFILE_CONFIG,
  );
  const errors = validateAuthProfileConfigInput(config);

  return (
    <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <ShieldPlus className="size-5" /> New authentication profile
        </DialogTitle>
        <DialogDescription>
          Creates a draft version. Publish it afterwards to make it
          selectable for a scan.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <FieldLabel
            htmlFor="auth-profile-name"
            hint="A label to identify this profile later, e.g. the target and role — Juice Shop — standard user."
          >
            Profile name
          </FieldLabel>
          <Input
            id="auth-profile-name"
            maxLength={160}
            placeholder="Juice Shop — standard user"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <AuthProfileConfigForm value={config} onChange={setConfig} />
        {errors.length > 0 ? (
          <Alert className="border-amber-500/30 bg-amber-500/5">
            <AlertDescription>
              <ul className="list-disc space-y-0.5 pl-4 text-xs">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <PendingAction>Create draft</PendingAction>
      </DialogFooter>
    </DialogContent>
  );
}
