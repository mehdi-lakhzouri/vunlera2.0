"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { projectsApi } from "@/lib/api/endpoints";
import type {
  ProjectDetail,
  ProjectPriority,
  ProjectVisibility,
} from "@/lib/api/types";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface ProjectFormInitial {
  id: string;
  name: string;
  description: string | null;
  visibility: ProjectVisibility;
  priority: ProjectPriority;
}

interface ProjectFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Provide to edit an existing project; omit to create a new one. */
  initial?: ProjectFormInitial;
  onSaved: (project: ProjectDetail) => void;
}

export function ProjectFormDialog({
  open,
  onOpenChange,
  initial,
  onSaved,
}: ProjectFormDialogProps) {
  const isEdit = Boolean(initial);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [visibility, setVisibility] = React.useState<ProjectVisibility>("PRIVATE");
  const [priority, setPriority] = React.useState<ProjectPriority>("MEDIUM");
  const [status, setStatus] = React.useState<"DRAFT" | "ACTIVE">("ACTIVE");
  const [busy, setBusy] = React.useState(false);

  // Reset the form whenever the dialog opens (syncs to the selected project).
  React.useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setName(initial?.name ?? "");
    setDescription(initial?.description ?? "");
    setVisibility(initial?.visibility ?? "PRIVATE");
    setPriority(initial?.priority ?? "MEDIUM");
    setStatus("ACTIVE");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [open, initial]);

  async function submit() {
    if (!name.trim()) return;
    setBusy(true);
    try {
      const { data } = isEdit
        ? await projectsApi.update(initial!.id, {
            name: name.trim(),
            description: description.trim() || undefined,
            visibility,
            priority,
          })
        : await projectsApi.create({
            name: name.trim(),
            description: description.trim() || undefined,
            visibility,
            priority,
            status,
          });
      toast.success(isEdit ? "Project updated." : "Project created.");
      onSaved(data);
      onOpenChange(false);
    } catch (e) {
      if (e instanceof ApiError && e.code === "PROJECT_SLUG_ALREADY_EXISTS") {
        toast.error("A project with a similar name already exists. Choose another name.");
      } else {
        toast.error(e instanceof ApiError ? e.message : "Could not save project.");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit project" : "New project"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update the project details."
              : "Create a project and assign members afterwards."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="project-name">Name</Label>
            <Input
              id="project-name"
              placeholder="Audit Juice Shop"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={150}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="project-description">Description</Label>
            <Textarea
              id="project-description"
              placeholder="Short mission statement…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Visibility</Label>
              <Select value={visibility} onValueChange={(v) => setVisibility(v as ProjectVisibility)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PRIVATE">Private</SelectItem>
                  <SelectItem value="INTERNAL">Internal</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Priority</Label>
              <Select value={priority} onValueChange={(v) => setPriority(v as ProjectPriority)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="LOW">Low</SelectItem>
                  <SelectItem value="MEDIUM">Medium</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="CRITICAL">Critical</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          {!isEdit && (
            <div className="space-y-1.5">
              <Label>Initial status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as "DRAFT" | "ACTIVE")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="DRAFT">Draft</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !name.trim()}>
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Saving…
              </>
            ) : isEdit ? (
              "Save changes"
            ) : (
              "Create project"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
