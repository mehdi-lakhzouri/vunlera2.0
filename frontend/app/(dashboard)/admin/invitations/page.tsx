"use client";

import * as React from "react";
import {
  CalendarDays,
  CheckCircle,
  Clock,
  Info,
  Loader2,
  Mail,
  MailPlus,
  MoreHorizontal,
  RefreshCw,
  Send,
  ShieldX,
  Ticket,
  Timer,
  UserPlus,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { invitationsApi } from "@/lib/api/endpoints";
import type { Invitation, InvitationStatus, UserRole } from "@/lib/api/types";
import { RequireAdmin } from "@/components/auth/require-auth";
import { BulkInviteDialog } from "@/components/invitations/bulk-invite-dialog";
import type { ColumnDef } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

interface InvitationRow extends Invitation {
  createdAtLocal: string;
  revokedAt?: string;
}

const ROLE_COLORS: Record<UserRole, string> = {
  ADMIN: "bg-red-500/10 text-red-600 border-red-500/30",
  PENTESTER: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  VIEWER: "bg-muted text-muted-foreground border-border",
};

const STATUS_META: Record<
  InvitationStatus,
  { icon: React.ReactNode; label: string; className: string }
> = {
  PENDING: {
    icon: <Clock className="size-3.5" />,
    label: "Pending",
    className: "bg-yellow-500/10 text-yellow-600 border-yellow-500/30",
  },
  ACCEPTED: {
    icon: <CheckCircle className="size-3.5" />,
    label: "Accepted",
    className: "bg-green-500/10 text-green-600 border-green-500/30",
  },
  EXPIRED: {
    icon: <XCircle className="size-3.5" />,
    label: "Expired",
    className: "bg-muted text-muted-foreground border-border",
  },
  REVOKED: {
    icon: <ShieldX className="size-3.5" />,
    label: "Revoked",
    className: "bg-red-500/10 text-red-600 border-red-500/30",
  },
};

function InvitationsPageInner() {
  const [rows, setRows] = React.useState<InvitationRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [detail, setDetail] = React.useState<InvitationRow | null>(null);
  const [revokeTarget, setRevokeTarget] = React.useState<InvitationRow | null>(null);
  const [resendTarget, setResendTarget] = React.useState<InvitationRow | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<UserRole>("PENTESTER");
  const [inviteBusy, setInviteBusy] = React.useState(false);
  const [inviteError, setInviteError] = React.useState<{
    title: string;
    description: string;
  } | null>(null);

  const [revokeIdOpen, setRevokeIdOpen] = React.useState(false);
  const [revokeId, setRevokeId] = React.useState("");
  const [revokeIdBusy, setRevokeIdBusy] = React.useState(false);

  function upsert(row: InvitationRow) {
    setRows((prev) => {
      const idx = prev.findIndex((r) => r.id === row.id);
      if (idx === -1) return [row, ...prev];
      const next = [...prev];
      next[idx] = { ...next[idx], ...row };
      return next;
    });
  }

  const loadInvitations = React.useCallback(async () => {
    try {
      const { data } = await invitationsApi.list({
        limit: 100,
        sortBy: "createdAt",
        sortOrder: "desc",
      });
      setRows(
        data.map((item) => ({
          ...item,
          createdAtLocal: item.createdAt ?? new Date().toISOString(),
        })),
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.message
          : "Could not load invitations.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    const timeout = window.setTimeout(() => void loadInvitations(), 0);
    return () => window.clearTimeout(timeout);
  }, [loadInvitations]);

  async function sendInvite() {
    setInviteBusy(true);
    setInviteError(null);
    try {
      const { data } = await invitationsApi.create(inviteEmail.trim(), inviteRole);
      upsert({
        ...data,
        createdAtLocal: data.createdAt ?? new Date().toISOString(),
      });
      toast.success(
        data.tempPassword
          ? `Invitation sent to ${data.email}. Temp password: ${data.tempPassword}`
          : `Invitation sent to ${data.email}.`,
      );
      setInviteOpen(false);
      setInviteEmail("");
      setInviteRole("PENTESTER");
    } catch (error) {
      if (error instanceof ApiError && error.code === "USER_ALREADY_EXISTS") {
        setInviteError({
          title: "This email already belongs to an existing user",
          description:
            error.message.includes("deleted user")
              ? "A soft-deleted user still reserves this email. Open Users, filter Deleted, then use Delete forever before sending a new invitation."
              : "The account already exists in the database. Use the Users page to review its status instead of creating a duplicate invitation.",
        });
      } else {
        toast.error(error instanceof ApiError ? error.message : "Could not send invitation.");
      }
    } finally {
      setInviteBusy(false);
    }
  }

  async function revoke(row: InvitationRow) {
    setBusyId(row.id);
    try {
      const { data } = await invitationsApi.revoke(row.id);
      upsert({ ...row, status: data.status, revokedAt: data.revokedAt });
      toast.success("Invitation revoked.");
      setRevokeTarget(null);
      if (detail?.id === row.id) {
        setDetail({ ...row, status: data.status, revokedAt: data.revokedAt });
      }
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not revoke invitation.");
    } finally {
      setBusyId(null);
    }
  }

  async function resend(row: InvitationRow) {
    setBusyId(row.id);
    try {
      await invitationsApi.resend(row.id);
      toast.success(`Invitation resent to ${row.email}`);
      setResendTarget(null);
      await loadInvitations();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Could not resend invitation.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function revokeByIdSubmit() {
    const id = revokeId.trim();
    if (!id) return;
    setRevokeIdBusy(true);
    try {
      const { data } = await invitationsApi.revoke(id);
      const existing = rows.find((r) => r.id === id);
      upsert({
        id,
        email: existing?.email ?? "—",
        role: existing?.role ?? "VIEWER",
        status: data.status,
        expiresAt: existing?.expiresAt ?? "",
        createdAtLocal: existing?.createdAtLocal ?? new Date().toISOString(),
        revokedAt: data.revokedAt,
      });
      toast.success("Invitation revoked.");
      setRevokeIdOpen(false);
      setRevokeId("");
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Could not revoke invitation.");
    } finally {
      setRevokeIdBusy(false);
    }
  }

  const columns: ColumnDef<InvitationRow>[] = [
    {
      accessorKey: "email",
      header: "Email",
      enableHiding: false,
      cell: ({ row }) => (
        <div className="flex items-center gap-2.5">
          <span className="flex size-7 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <Ticket className="size-3.5" />
          </span>
          <span className="text-sm font-medium">{row.original.email}</span>
        </div>
      ),
    },
    {
      accessorKey: "role",
      header: "Role",
      cell: ({ row }) => (
        <Badge variant="outline" className={cn("text-xs capitalize", ROLE_COLORS[row.original.role])}>
          {row.original.role.toLowerCase()}
        </Badge>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const meta = STATUS_META[row.original.status];
        return (
          <Badge variant="outline" className={cn("gap-1 text-xs", meta.className)}>
            {meta.icon}
            {meta.label}
          </Badge>
        );
      },
    },
    {
      accessorKey: "expiresAt",
      header: "Expires",
      cell: ({ row }) =>
        row.original.expiresAt ? (
          <span className="text-xs text-muted-foreground">
            {new Date(row.original.expiresAt).toLocaleString([], {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        ),
    },
    {
      id: "actions",
      enableHiding: false,
      cell: ({ row }) => {
        const inv = row.original;
        return (
          <div data-no-row-click className="text-right">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" disabled={busyId === inv.id}>
                  {busyId === inv.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MoreHorizontal className="size-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setDetail(inv)}>View details</DropdownMenuItem>
                <DropdownMenuItem onClick={() => void navigator.clipboard.writeText(inv.id)}>
                  Copy ID
                </DropdownMenuItem>
                {(inv.status === "PENDING" || inv.status === "EXPIRED") && (
                  <DropdownMenuItem onClick={() => setResendTarget(inv)}>
                    <RefreshCw className="size-4" /> Resend
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  disabled={inv.status !== "PENDING"}
                  onClick={() => setRevokeTarget(inv)}
                >
                  <ShieldX className="size-4" /> Revoke
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Invitations</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Invite new members and manage pending invitations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Popover open={revokeIdOpen} onOpenChange={setRevokeIdOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm">
                <ShieldX className="size-4" /> Revoke by ID
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-80">
              <div className="space-y-3">
                <div className="space-y-1">
                  <p className="text-sm font-medium">Revoke an invitation</p>
                  <p className="text-xs text-muted-foreground">
                    Paste an invitation ID (inv_…) to revoke it.
                  </p>
                </div>
                <Input
                  placeholder="inv_…"
                  value={revokeId}
                  onChange={(e) => setRevokeId(e.target.value)}
                />
                <Button
                  size="sm"
                  className="w-full"
                  disabled={revokeIdBusy || !revokeId.trim()}
                  onClick={revokeByIdSubmit}
                >
                  {revokeIdBusy ? <><Loader2 className="size-4 animate-spin" /> Revoking…</> : "Revoke invitation"}
                </Button>
              </div>
            </PopoverContent>
          </Popover>
          <Button variant="outline" size="sm" onClick={() => setBulkOpen(true)}>
            <UserPlus className="size-4" /> Bulk invite
          </Button>
          <Button size="sm" onClick={() => setInviteOpen(true)}>
            <MailPlus className="size-4" /> Invite user
          </Button>
        </div>
      </div>

      <BulkInviteDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        onDone={() => void loadInvitations()}
      />

      <div className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-3.5 shrink-0" />
        <p>
          For security, invitation links are delivered by email only and are
          never shown here. This table lists invitations stored in the database;
          use{" "}
          <span className="font-medium text-foreground">Revoke by ID</span> to
          revoke any other pending invitation.
        </p>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(inv) => inv.id}
        searchKey="email"
        searchPlaceholder={loading ? "Loading invitations..." : "Search by email…"}
        onRowClick={(inv) => setDetail(inv)}
      />

      {/* Detail sheet */}
      <Sheet open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <SheetContent className="h-dvh w-full overflow-hidden p-0 sm:max-w-xl">
          {detail && (
            <>
              <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
                <div className="flex items-start gap-4">
                  <span className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary ring-1 ring-border">
                    <MailPlus className="size-7" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="truncate text-xl">{detail.email}</SheetTitle>
                      <Badge variant="outline" className={cn("capitalize", ROLE_COLORS[detail.role])}>
                        {detail.role.toLowerCase()}
                      </Badge>
                    </div>
                    <SheetDescription className="mt-1 flex items-center gap-1.5">
                      <Mail className="size-3.5" />
                      <span className="truncate">Invitation delivery target</span>
                    </SheetDescription>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className={cn("gap-1.5 rounded-xl", STATUS_META[detail.status].className)}>
                        {STATUS_META[detail.status].icon}
                        {STATUS_META[detail.status].label}
                      </Badge>
                      <Badge variant="secondary" className="gap-1.5 rounded-xl">
                        <Timer className="size-3.5" />
                        {detail.expiresAt ? `Expires ${new Date(detail.expiresAt).toLocaleDateString()}` : "No expiry"}
                      </Badge>
                    </div>
                  </div>
                </div>
              </SheetHeader>

              <ScrollArea className="min-h-0 flex-1">
                <div className="space-y-4 p-6">
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <UserPlus className="size-4" />
                        Recipient
                      </CardTitle>
                      <CardDescription>Who this invitation was issued for.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="invitation-email">Email address</Label>
                        <Input id="invitation-email" readOnly value={detail.email} className="h-10" />
                      </div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label>Assigned role</Label>
                          <div className="rounded-2xl border bg-muted/30 px-3 py-2">
                            <Badge variant="outline" className={cn("capitalize", ROLE_COLORS[detail.role])}>
                              {detail.role.toLowerCase()}
                            </Badge>
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <Label>Status</Label>
                          <div className="rounded-2xl border bg-muted/30 px-3 py-2">
                            <Badge variant="outline" className={cn("gap-1.5", STATUS_META[detail.status].className)}>
                              {STATUS_META[detail.status].icon}
                              {STATUS_META[detail.status].label}
                            </Badge>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <CalendarDays className="size-4" />
                        Timeline
                      </CardTitle>
                      <CardDescription>Lifecycle dates for this invitation.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {[
                        {
                          label: "Created",
                          value: new Date(detail.createdAtLocal).toLocaleString(),
                          icon: <Send className="size-4" />,
                        },
                        {
                          label: "Expires",
                          value: detail.expiresAt ? new Date(detail.expiresAt).toLocaleString() : "—",
                          icon: <Clock className="size-4" />,
                        },
                        ...(detail.revokedAt
                          ? [
                              {
                                label: "Revoked",
                                value: new Date(detail.revokedAt).toLocaleString(),
                                icon: <ShieldX className="size-4" />,
                              },
                            ]
                          : []),
                      ].map((item) => (
                        <div key={item.label} className="flex items-start gap-3 rounded-2xl border bg-muted/25 px-3 py-2">
                          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-background text-muted-foreground ring-1 ring-border">
                            {item.icon}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-medium">{item.label}</p>
                            <p className="truncate text-xs text-muted-foreground">{item.value}</p>
                          </div>
                        </div>
                      ))}
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Security note</CardTitle>
                      <CardDescription>Invitation links are intentionally not displayed here.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-start gap-2 rounded-2xl border bg-muted/30 px-3 py-2 text-sm text-muted-foreground">
                        <Info className="mt-0.5 size-4 shrink-0" />
                        <p>
                          The link is delivered by email only. Revoke this invitation if the recipient
                          should no longer be able to finish onboarding.
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                </div>
              </ScrollArea>

              <SheetFooter className="border-t bg-background p-4">
                {detail.status === "PENDING" ? (
                  <Button
                    variant="outline"
                    className="w-full text-destructive"
                    disabled={busyId === detail.id}
                    onClick={() => setRevokeTarget(detail)}
                  >
                    <ShieldX className="size-4" /> Revoke invitation
                  </Button>
                ) : (
                  <Button variant="outline" className="w-full" disabled>
                    No action available
                  </Button>
                )}
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Invite dialog */}
      <Dialog
        open={inviteOpen}
        onOpenChange={(open) => {
          setInviteOpen(open);
          if (!open) setInviteError(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite user</DialogTitle>
            <DialogDescription>Send an invitation email with a secure link.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {inviteError ? (
              <Alert variant="destructive" className="border-destructive/30 bg-destructive/10">
                <Info className="size-4" />
                <AlertTitle>{inviteError.title}</AlertTitle>
                <AlertDescription>{inviteError.description}</AlertDescription>
              </Alert>
            ) : null}
            <div className="space-y-1.5">
              <Label htmlFor="invite-email">Email address</Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="user@company.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as UserRole)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="PENTESTER">Pentester</SelectItem>
                  <SelectItem value="VIEWER">Viewer</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>Cancel</Button>
            <Button onClick={sendInvite} disabled={inviteBusy || !inviteEmail.trim()}>
              {inviteBusy ? <><Loader2 className="size-4 animate-spin" /> Sending…</> : "Send invitation"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Resend confirm */}
      <AlertDialog open={!!resendTarget} onOpenChange={(o) => !o && setResendTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Resend invitation?</AlertDialogTitle>
            <AlertDialogDescription>
              Resend invitation to {resendTarget?.email}? A new temporary
              password will be generated and the previous one will be revoked.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => resendTarget && resend(resendTarget)}
            >
              Resend invitation
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Revoke confirm */}
      <AlertDialog open={!!revokeTarget} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke invitation?</AlertDialogTitle>
            <AlertDialogDescription>
              The invitation for {revokeTarget?.email} will be revoked and its
              link will stop working immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white"
              onClick={() => revokeTarget && revoke(revokeTarget)}
            >
              Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function InvitationsPage() {
  return (
    <RequireAdmin>
      <InvitationsPageInner />
    </RequireAdmin>
  );
}
