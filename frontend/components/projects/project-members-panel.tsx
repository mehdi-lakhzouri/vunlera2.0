"use client";

import * as React from "react";
import { Loader2, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { adminUsersApi, projectsApi } from "@/lib/api/endpoints";
import type {
  AdminUserListItem,
  ProjectMember,
  ProjectMemberRole,
  ProjectMemberStatus,
} from "@/lib/api/types";
import { PROJECT_ROLE_BADGE } from "@/lib/projects/ui";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";

function initials(value: string): string {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (parts[0] ?? value).slice(0, 2).toUpperCase();
}

interface Props {
  projectId: string;
  canManage: boolean;
  /** Adding members is blocked while the project is archived. */
  addingDisabled: boolean;
  onChanged?: () => void;
}

export function ProjectMembersPanel({
  projectId,
  canManage,
  addingDisabled,
  onChanged,
}: Props) {
  const [members, setMembers] = React.useState<ProjectMember[]>([]);
  const [statusView, setStatusView] = React.useState<ProjectMemberStatus>("ACTIVE");
  const [loading, setLoading] = React.useState(true);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [addOpen, setAddOpen] = React.useState(false);
  const [removeTarget, setRemoveTarget] = React.useState<ProjectMember | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await projectsApi.members.list(projectId, {
        status: statusView,
        limit: 100,
      });
      setMembers(data);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to load members.");
    } finally {
      setLoading(false);
    }
  }, [projectId, statusView]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function changeRole(member: ProjectMember, role: ProjectMemberRole) {
    if (role === member.role) return;
    setBusyId(member.id);
    try {
      await projectsApi.members.updateRole(projectId, member.id, role);
      setMembers((prev) => prev.map((m) => (m.id === member.id ? { ...m, role } : m)));
      toast.success("Role updated.");
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not update role.");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmRemove() {
    if (!removeTarget) return;
    setBusyId(removeTarget.id);
    try {
      await projectsApi.members.remove(projectId, removeTarget.id);
      toast.success("Member removed.");
      setRemoveTarget(null);
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not remove member.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Select value={statusView} onValueChange={(v) => setStatusView(v as ProjectMemberStatus)}>
            <SelectTrigger className="h-8 w-[130px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ACTIVE">Active</SelectItem>
              <SelectItem value="REMOVED">Removed</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-xs text-muted-foreground">{members.length} member(s)</span>
        </div>
        {canManage && (
          <Button
            size="sm"
            onClick={() => setAddOpen(true)}
            disabled={addingDisabled}
            title={addingDisabled ? "Restore the project to add members" : undefined}
          >
            <UserPlus className="size-4" /> Add members
          </Button>
        )}
      </div>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : members.length === 0 ? (
        <div className="rounded-2xl border border-dashed py-12 text-center text-sm text-muted-foreground">
          {statusView === "ACTIVE" ? "No active members yet." : "No removed members."}
        </div>
      ) : (
        <div className="space-y-2">
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 rounded-2xl border p-3">
              <Avatar className="size-9">
                <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                  {initials(m.user.displayName)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.user.displayName}</p>
                <p className="truncate text-xs text-muted-foreground">{m.user.email}</p>
              </div>
              {canManage && statusView === "ACTIVE" ? (
                <Select
                  value={m.role}
                  onValueChange={(v) => changeRole(m, v as ProjectMemberRole)}
                  disabled={busyId === m.id}
                >
                  <SelectTrigger className="h-8 w-[130px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="PENTESTER">Pentester</SelectItem>
                    <SelectItem value="VIEWER">Viewer</SelectItem>
                  </SelectContent>
                </Select>
              ) : (
                <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_ROLE_BADGE[m.role])}>
                  {m.role.toLowerCase()}
                </Badge>
              )}
              {canManage && statusView === "ACTIVE" && (
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-muted-foreground hover:text-destructive"
                  disabled={busyId === m.id}
                  onClick={() => setRemoveTarget(m)}
                >
                  {busyId === m.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                </Button>
              )}
            </div>
          ))}
        </div>
      )}

      {canManage && (
        <AddMembersDialog
          open={addOpen}
          onOpenChange={setAddOpen}
          projectId={projectId}
          existingUserIds={members.filter((m) => m.status === "ACTIVE").map((m) => m.user.id)}
          onAdded={async () => {
            await load();
            onChanged?.();
          }}
        />
      )}

      <ConfirmDialog
        open={!!removeTarget}
        onOpenChange={(o) => !o && setRemoveTarget(null)}
        title={`Remove ${removeTarget?.user.displayName}?`}
        description="They lose access to this project and are notified. Their assignment is kept as removed history."
        confirmLabel="Remove member"
        destructive
        onConfirm={confirmRemove}
      />
    </div>
  );
}

function AddMembersDialog({
  open,
  onOpenChange,
  projectId,
  existingUserIds,
  onAdded,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  projectId: string;
  existingUserIds: string[];
  onAdded: () => Promise<void>;
}) {
  const [users, setUsers] = React.useState<AdminUserListItem[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [role, setRole] = React.useState<ProjectMemberRole>("PENTESTER");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    /* eslint-disable react-hooks/set-state-in-effect */
    setSelected(new Set());
    setRole("PENTESTER");
    setLoading(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    void (async () => {
      try {
        const { data } = await adminUsersApi.list({ limit: 100, status: "ACTIVE" });
        const existing = new Set(existingUserIds);
        setUsers(
          data.filter(
            (u) => (u.role === "PENTESTER" || u.role === "VIEWER") && !existing.has(u.id),
          ),
        );
      } catch (e) {
        toast.error(e instanceof ApiError ? e.message : "Failed to load users.");
      } finally {
        setLoading(false);
      }
    })();
  }, [open, existingUserIds]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function submit() {
    const ids = [...selected];
    if (ids.length === 0) return;
    setBusy(true);
    try {
      if (ids.length === 1) {
        await projectsApi.members.add(projectId, ids[0], role);
      } else {
        await projectsApi.members.bulkAdd(projectId, ids.map((userId) => ({ userId, role })));
      }
      toast.success(`Added ${ids.length} member(s).`);
      onOpenChange(false);
      await onAdded();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Could not add members.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add members</DialogTitle>
          <DialogDescription>
            Select pentesters or viewers to assign. They will be notified.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Project role</span>
            <Select value={role} onValueChange={(v) => setRole(v as ProjectMemberRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="PENTESTER">Pentester</SelectItem>
                <SelectItem value="VIEWER">Viewer</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="rounded-2xl border">
            <ScrollArea className="h-64">
              {loading ? (
                <div className="space-y-2 p-3">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-10 w-full" />
                  ))}
                </div>
              ) : users.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground">
                  No assignable users available.
                </div>
              ) : (
                <div className="divide-y">
                  {users.map((u) => {
                    const label =
                      u.profile?.displayName ||
                      [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(" ") ||
                      u.email;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => toggle(u.id)}
                        className={cn(
                          "flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-muted/50",
                          selected.has(u.id) && "bg-primary/5",
                        )}
                      >
                        <Checkbox checked={selected.has(u.id)} aria-label={`Select ${u.email}`} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{label}</p>
                          <p className="truncate text-xs text-muted-foreground">{u.email}</p>
                        </div>
                        <Badge variant="outline" className="text-[10px] capitalize">
                          {u.role.toLowerCase()}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              )}
            </ScrollArea>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || selected.size === 0}>
            {busy ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Adding…
              </>
            ) : (
              `Add ${selected.size || ""}`.trim()
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
