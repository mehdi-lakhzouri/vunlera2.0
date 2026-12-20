"use client";

import * as React from "react";
import { PendingAction } from "@/components/scanning/pending-action";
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
import type { ActiveScanPolicy } from "@/lib/scanning/types";
import { Copy } from "lucide-react";

export function ClonePolicyDialog({
  policy,
  onOpenChange,
}: {
  /** The policy to clone; the dialog is open while there is one. */
  policy: ActiveScanPolicy | null;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={policy !== null} onOpenChange={onOpenChange}>
      {policy && <ClonePolicyForm key={policy.id} policy={policy} />}
    </Dialog>
  );
}

function ClonePolicyForm({ policy }: { policy: ActiveScanPolicy }) {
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
        <PendingAction>Create draft</PendingAction>
      </DialogFooter>
    </DialogContent>
  );
}
