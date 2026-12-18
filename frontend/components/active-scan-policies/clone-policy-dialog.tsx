"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ActiveScanPolicy } from "@/lib/api/types";
import { Copy, Loader2 } from "lucide-react";

export function ClonePolicyDialog({
  policy,
  open,
  busy,
  onOpenChange,
  onSubmit,
}: {
  policy: ActiveScanPolicy | null;
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (body: {
    displayName: string;
    description?: string;
  }) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {policy && (
        <ClonePolicyForm
          key={policy.id}
          policy={policy}
          busy={busy}
          onSubmit={onSubmit}
        />
      )}
    </Dialog>
  );
}

function ClonePolicyForm({
  policy,
  busy,
  onSubmit,
}: {
  policy: ActiveScanPolicy;
  busy: boolean;
  onSubmit: (body: {
    displayName: string;
    description?: string;
  }) => Promise<void>;
}) {
  const [displayName, setDisplayName] = React.useState(
    `${policy.displayName} Custom`,
  );
  const [description, setDescription] = React.useState(
    policy.description ?? "",
  );

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <Copy className="size-5" /> Clone policy
        </DialogTitle>
        <DialogDescription>
          Creates an editable custom draft from the latest published version of{" "}
          {policy.displayName}.
        </DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="clone-policy-name">Name</Label>
          <Input
            id="clone-policy-name"
            maxLength={160}
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="clone-policy-description">Description</Label>
          <Textarea
            id="clone-policy-description"
            maxLength={2000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </div>
      </div>
      <DialogFooter>
        <Button
          disabled={busy || displayName.trim().length === 0}
          onClick={() =>
            void onSubmit({
              displayName: displayName.trim(),
              description: description.trim() || undefined,
            })
          }
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          Create draft
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}
