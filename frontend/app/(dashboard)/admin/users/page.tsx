"use client";

import * as React from "react";
import {
  Activity,
  AlertCircle,
  CalendarDays,
  CheckCircle,
  Clock,
  Loader2,
  Mail,
  MoreHorizontal,
  Phone,
  Plus,
  ShieldBan,
  ShieldCheck,
  Trash2,
  UserCog,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError, resolveAssetUrl } from "@/lib/api/client";
import { adminUsersApi, invitationsApi } from "@/lib/api/endpoints";
import type {
  AdminUserDetail,
  AdminUserListItem,
  UserRole,
  UserStatus,
} from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-context";
import { RequireAdmin } from "@/components/auth/require-auth";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const ROLE_COLORS: Record<UserRole, string> = {
  ADMIN: "bg-red-500/10 text-red-600 border-red-500/30",
  PENTESTER: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  VIEWER: "bg-muted text-muted-foreground border-border",
};

const STATUS_META: Record<
  UserStatus,
  { icon: React.ReactNode; label: string }
> = {
  ACTIVE: {
    icon: <CheckCircle className="size-3.5 text-green-500" />,
    label: "Active",
  },
  INVITED: {
    icon: <Clock className="size-3.5 text-sky-500" />,
    label: "Invited",
  },
  SUSPENDED: {
    icon: <AlertCircle className="size-3.5 text-orange-500" />,
    label: "Suspended",
  },
  PENDING: {
    icon: <Clock className="size-3.5 text-yellow-500" />,
    label: "Pending",
  },
  DELETED: {
    icon: <XCircle className="size-3.5 text-muted-foreground" />,
    label: "Deleted",
  },
};

type UserIdentity = {
  profile: {
    firstName?: string | null;
    lastName?: string | null;
    displayName?: string | null;
  } | null;
  email: string;
};

function initialsFromWords(value: string): string {
  const words = value
    .trim()
    .split(/[\s._+-]+/)
    .filter(Boolean);

  if (words.length >= 2) {
    return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  }

  return (words[0] ?? value).slice(0, 2).toUpperCase();
}

function initialsOf(u: UserIdentity) {
  const profileInitials = [
    u.profile?.firstName?.trim()[0],
    u.profile?.lastName?.trim()[0],
  ]
    .filter(Boolean)
    .join("");

  if (profileInitials) return profileInitials.toUpperCase();
  if (u.profile?.displayName?.trim()) {
    return initialsFromWords(u.profile.displayName);
  }

  return initialsFromWords(u.email.split("@")[0] || u.email);
}

function displayNameOf(u: UserIdentity) {
  const displayName = u.profile?.displayName?.trim();
  if (displayName) return displayName;

  const fullName = [u.profile?.firstName, u.profile?.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");

  return fullName || u.email;
}

function DetailField({
  label,
  value,
  icon,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </Label>
      <div className="rounded-2xl border bg-muted/30 px-3 py-2 text-sm">
        {value}
      </div>
    </div>
  );
}

function UsersPageInner() {
  const { user: currentUser } = useAuth();
  const [rows, setRows] = React.useState<AdminUserListItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [roleFilter, setRoleFilter] = React.useState<string>("all");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");

  const [detail, setDetail] = React.useState<AdminUserDetail | null>(null);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [deleteTarget, setDeleteTarget] =
    React.useState<AdminUserListItem | null>(null);
  const [hardDeleteTarget, setHardDeleteTarget] =
    React.useState<AdminUserListItem | null>(null);
  const [bulkConfirm, setBulkConfirm] = React.useState<{
    type: "delete" | "suspend" | "hardDelete";
    users: AdminUserListItem[];
  } | null>(null);
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<UserRole>("PENTESTER");
  const [inviteBusy, setInviteBusy] = React.useState(false);
  const [inviteError, setInviteError] = React.useState<{
    title: string;
    description: string;
  } | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await adminUsersApi.list({
        role: roleFilter === "all" ? undefined : (roleFilter as UserRole),
        status:
          statusFilter === "all" ? undefined : (statusFilter as UserStatus),
        limit: 100,
      });
      setRows(data);
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Failed to load users.",
      );
    } finally {
      setLoading(false);
    }
  }, [roleFilter, statusFilter]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function openDetail(id: string) {
    setDetailId(id);
    setDetailLoading(true);
    setDetail(null);
    try {
      const { data } = await adminUsersApi.detail(id);
      setDetail(data);
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Failed to load user.",
      );
      setDetailId(null);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  async function changeStatus(id: string, status: UserStatus) {
    setBusyId(id);
    try {
      await adminUsersApi.setStatus(id, status);
      toast.success(
        status === "SUSPENDED" ? "User suspended." : "User reactivated.",
      );
      await load();
      if (detailId === id) await openDetail(id);
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Action failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    try {
      await adminUsersApi.remove(deleteTarget.id);
      toast.success("User deleted.");
      setDeleteTarget(null);
      if (detailId === deleteTarget.id) {
        setDetailId(null);
        setDetail(null);
      }
      await load();
    } catch (error) {
      toast.error(error instanceof ApiError ? error.message : "Delete failed.");
    } finally {
      setBusyId(null);
    }
  }

  async function confirmHardDelete() {
    if (!hardDeleteTarget) return;
    setBusyId(hardDeleteTarget.id);
    try {
      await adminUsersApi.hardDelete(hardDeleteTarget.id);
      toast.success("User permanently deleted.");
      setHardDeleteTarget(null);
      if (detailId === hardDeleteTarget.id) {
        setDetailId(null);
        setDetail(null);
      }
      await load();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Permanent delete failed.",
      );
    } finally {
      setBusyId(null);
    }
  }

  async function confirmBulkAction() {
    if (!bulkConfirm) return;
    setBulkBusy(true);
    try {
      if (bulkConfirm.type === "hardDelete") {
        await Promise.all(
          bulkConfirm.users.map((user) => adminUsersApi.hardDelete(user.id)),
        );
        toast.success(
          `${bulkConfirm.users.length} user(s) permanently deleted.`,
        );
        if (
          detailId &&
          bulkConfirm.users.some((user) => user.id === detailId)
        ) {
          setDetailId(null);
          setDetail(null);
        }
      } else if (bulkConfirm.type === "delete") {
        await Promise.all(
          bulkConfirm.users.map((user) => adminUsersApi.remove(user.id)),
        );
        toast.success(`${bulkConfirm.users.length} user(s) deleted.`);
        if (
          detailId &&
          bulkConfirm.users.some((user) => user.id === detailId)
        ) {
          setDetailId(null);
          setDetail(null);
        }
      } else {
        await Promise.all(
          bulkConfirm.users.map((user) =>
            adminUsersApi.setStatus(user.id, "SUSPENDED", "Bulk suspension"),
          ),
        );
        toast.success(`${bulkConfirm.users.length} user(s) suspended.`);
        if (
          detailId &&
          bulkConfirm.users.some((user) => user.id === detailId)
        ) {
          await openDetail(detailId);
        }
      }
      setBulkConfirm(null);
      await load();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Bulk action failed.",
      );
    } finally {
      setBulkBusy(false);
    }
  }

  async function sendInvite() {
    setInviteBusy(true);
    setInviteError(null);
    try {
      await invitationsApi.create(inviteEmail.trim(), inviteRole);
      toast.success(`Invitation sent to ${inviteEmail.trim()}.`);
      setInviteOpen(false);
      setInviteEmail("");
      setInviteRole("PENTESTER");
    } catch (error) {
      if (error instanceof ApiError && error.code === "USER_ALREADY_EXISTS") {
        setInviteError({
          title: "This email already belongs to an existing user",
          description: error.message.includes("deleted user")
            ? "A soft-deleted user still reserves this email. Filter Deleted users, then use Delete forever before inviting this address again."
            : "The account already exists in the database. Review it in this users table instead of creating a duplicate invitation.",
        });
      } else {
        toast.error(
          error instanceof ApiError
            ? error.message
            : "Could not send invitation.",
        );
      }
    } finally {
      setInviteBusy(false);
    }
  }

  const columns: ColumnDef<AdminUserListItem>[] = [
    {
      id: "select",
      header: ({ table }) => (
        <div data-no-row-click>
          <Checkbox
            aria-label="Select all visible users"
            checked={table.getIsAllPageRowsSelected()}
            onCheckedChange={(value) =>
              table.toggleAllPageRowsSelected(!!value)
            }
          />
        </div>
      ),
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => (
        <div data-no-row-click>
          <Checkbox
            aria-label={`Select ${row.original.email}`}
            checked={row.getIsSelected()}
            onCheckedChange={(value) => row.toggleSelected(!!value)}
          />
        </div>
      ),
    },
    {
      id: "user",
      header: "User",
      enableHiding: false,
      cell: ({ row }) => {
        const u = row.original;
        return (
          <div className="flex items-center gap-3">
            <Avatar className="size-8">
              <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">
                {initialsOf(u)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{displayNameOf(u)}</p>
              <p className="truncate text-xs text-muted-foreground">
                {u.email}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "email",
      header: "Email",
      cell: ({ row }) => (
        <span className="text-sm text-muted-foreground">
          {row.original.email}
        </span>
      ),
    },
    {
      accessorKey: "role",
      header: "Role",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={cn("text-xs capitalize", ROLE_COLORS[row.original.role])}
        >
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
          <div className="flex items-center gap-1.5">
            {meta.icon}
            <span className="text-sm">{meta.label}</span>
          </div>
        );
      },
    },
    {
      accessorKey: "createdAt",
      header: "Created",
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.original.createdAt).toLocaleDateString()}
        </span>
      ),
    },
    {
      id: "actions",
      enableHiding: false,
      cell: ({ row }) => {
        const u = row.original;
        const isSelf = currentUser?.id === u.id;
        return (
          <div
            data-no-row-click
            className="text-right"
            onClick={(event) => event.stopPropagation()}
            onPointerDown={(event) => event.stopPropagation()}
          >
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={busyId === u.id}
                >
                  {busyId === u.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MoreHorizontal className="size-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => openDetail(u.id)}>
                  View details
                </DropdownMenuItem>
                {u.status === "ACTIVE" ? (
                  <DropdownMenuItem
                    onSelect={() => changeStatus(u.id, "SUSPENDED")}
                    className="text-orange-600"
                  >
                    <ShieldBan className="size-4" /> Suspend
                  </DropdownMenuItem>
                ) : u.status === "SUSPENDED" ? (
                  <DropdownMenuItem
                    onSelect={() => changeStatus(u.id, "ACTIVE")}
                    className="text-green-600"
                  >
                    <ShieldCheck className="size-4" /> Reactivate
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                {u.status === "DELETED" ? (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    disabled={isSelf}
                    onSelect={() => setHardDeleteTarget(u)}
                  >
                    <Trash2 className="size-4" /> Delete forever
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    disabled={isSelf}
                    onSelect={() => setDeleteTarget(u)}
                  >
                    <Trash2 className="size-4" /> Delete
                  </DropdownMenuItem>
                )}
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
          <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Manage platform users, roles, and access.
          </p>
        </div>
        <Button size="sm" onClick={() => setInviteOpen(true)}>
          <Plus className="size-4" /> Invite user
        </Button>
      </div>

      <DataTable
        columns={columns}
        data={rows}
        getRowId={(user) => user.id}
        loading={loading}
        searchKey="email"
        searchPlaceholder="Search by email…"
        onRowClick={(u) => openDetail(u.id)}
        toolbar={
          <div className="flex items-center gap-2">
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="h-9 w-[130px]">
                <SelectValue placeholder="Role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All roles</SelectItem>
                <SelectItem value="ADMIN">Admin</SelectItem>
                <SelectItem value="PENTESTER">Pentester</SelectItem>
                <SelectItem value="VIEWER">Viewer</SelectItem>
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-[140px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="ACTIVE">Active</SelectItem>
                <SelectItem value="INVITED">Invited</SelectItem>
                <SelectItem value="SUSPENDED">Suspended</SelectItem>
                <SelectItem value="PENDING">Pending</SelectItem>
                <SelectItem value="DELETED">Deleted</SelectItem>
              </SelectContent>
            </Select>
          </div>
        }
        bulkActions={(selectedRows) => {
          const deletable = selectedRows.filter(
            (user) => user.id !== currentUser?.id && user.status !== "DELETED",
          );
          const suspendable = selectedRows.filter(
            (user) => user.id !== currentUser?.id && user.status === "ACTIVE",
          );
          const hardDeletable = selectedRows.filter(
            (user) => user.status === "DELETED",
          );

          return (
            <div className="flex items-center gap-2 rounded-2xl border bg-background px-2 py-1 shadow-sm">
              <Badge variant="secondary" className="rounded-xl">
                {selectedRows.length} selected
              </Badge>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-orange-600"
                disabled={suspendable.length === 0 || bulkBusy}
                onClick={() =>
                  setBulkConfirm({ type: "suspend", users: suspendable })
                }
              >
                <ShieldBan className="size-4" />
                Suspend
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-destructive"
                disabled={deletable.length === 0 || bulkBusy}
                onClick={() =>
                  setBulkConfirm({ type: "delete", users: deletable })
                }
              >
                <Trash2 className="size-4" />
                Delete
              </Button>
              {hardDeletable.length > 0 && (
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 border-destructive/40 text-destructive"
                  disabled={bulkBusy}
                  onClick={() =>
                    setBulkConfirm({ type: "hardDelete", users: hardDeletable })
                  }
                >
                  <Trash2 className="size-4" />
                  Delete forever ({hardDeletable.length})
                </Button>
              )}
            </div>
          );
        }}
      />

      {/* Detail sheet */}
      <Sheet
        open={!!detailId}
        onOpenChange={(open) => {
          if (!open) {
            setDetailId(null);
            setDetail(null);
            setDetailLoading(false);
          }
        }}
      >
        <SheetContent className="h-dvh w-full overflow-hidden p-0 sm:max-w-xl">
          {detailLoading || !detail ? (
            <div className="space-y-4 p-6">
              <SheetHeader className="p-0 pr-10">
                <SheetTitle>User details</SheetTitle>
                <SheetDescription>Loading…</SheetDescription>
              </SheetHeader>
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : (
            <>
              <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
                <div className="flex items-start gap-4">
                  <Avatar className="size-16 rounded-2xl ring-1 ring-border">
                    {resolveAssetUrl(detail.profile?.avatarUrl) ? (
                      <AvatarImage
                        src={resolveAssetUrl(detail.profile?.avatarUrl)!}
                        alt=""
                      />
                    ) : null}
                    <AvatarFallback className="rounded-2xl bg-primary/10 text-base font-semibold text-primary">
                      {initialsOf(detail)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="truncate text-xl">
                        {displayNameOf(detail)}
                      </SheetTitle>
                      <Badge
                        variant="outline"
                        className={cn("capitalize", ROLE_COLORS[detail.role])}
                      >
                        {detail.role.toLowerCase()}
                      </Badge>
                    </div>
                    <SheetDescription className="mt-1 flex items-center gap-1.5">
                      <Mail className="size-3.5" />
                      <span className="truncate">{detail.email}</span>
                    </SheetDescription>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="gap-1.5 rounded-xl">
                        {STATUS_META[detail.status].icon}
                        {STATUS_META[detail.status].label}
                      </Badge>
                      <Badge
                        variant={
                          detail.emailVerifiedAt ? "secondary" : "outline"
                        }
                        className="rounded-xl"
                      >
                        {detail.emailVerifiedAt
                          ? "verified email"
                          : "email not verified"}
                      </Badge>
                      {detail.mustChangePassword ? (
                        <Badge
                          variant="outline"
                          className="rounded-xl border-yellow-500/30 bg-yellow-500/10 text-yellow-700"
                        >
                          password change required
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                </div>
              </SheetHeader>

              <ScrollArea className="min-h-0 flex-1">
                <div className="space-y-5 p-6">
                  <Tabs defaultValue="profile" className="w-full">
                    <TabsList className="grid h-9 w-full grid-cols-3">
                      <TabsTrigger value="profile">Profile</TabsTrigger>
                      <TabsTrigger value="access">Access</TabsTrigger>
                      <TabsTrigger value="activity">Activity</TabsTrigger>
                    </TabsList>

                    <TabsContent value="profile" className="mt-4 space-y-4">
                      <Card>
                        <CardHeader>
                          <CardTitle className="flex items-center gap-2">
                            <UserCog className="size-4" />
                            Identity
                          </CardTitle>
                          <CardDescription>
                            Read-only user profile data from the database.
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="grid gap-4 sm:grid-cols-2">
                          <DetailField
                            label="First name"
                            value={detail.profile?.firstName ?? "—"}
                          />
                          <DetailField
                            label="Last name"
                            value={detail.profile?.lastName ?? "—"}
                          />
                          <div className="sm:col-span-2">
                            <DetailField
                              label="Display name"
                              value={
                                detail.profile?.displayName ??
                                displayNameOf(detail)
                              }
                            />
                          </div>
                        </CardContent>
                      </Card>

                      <Card>
                        <CardHeader>
                          <CardTitle>Contact</CardTitle>
                          <CardDescription>
                            Email and recovery contact information.
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="space-y-1.5">
                            <Label htmlFor="detail-email">Work email</Label>
                            <div className="relative">
                              <Input
                                id="detail-email"
                                readOnly
                                value={detail.email}
                                className="h-10 pr-24"
                              />
                              <Badge
                                variant={
                                  detail.emailVerifiedAt
                                    ? "secondary"
                                    : "outline"
                                }
                                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-xl"
                              >
                                {detail.emailVerifiedAt
                                  ? "verified"
                                  : "unverified"}
                              </Badge>
                            </div>
                          </div>
                          <div className="space-y-1.5">
                            <Label
                              htmlFor="detail-phone"
                              className="flex items-center gap-1.5"
                            >
                              <Phone className="size-3.5" />
                              Phone
                            </Label>
                            <Input
                              id="detail-phone"
                              readOnly
                              value={detail.profile?.phone ?? "Not provided"}
                              className="h-10"
                            />
                          </div>
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="access" className="mt-4 space-y-4">
                      <Card>
                        <CardHeader>
                          <CardTitle>Role and status</CardTitle>
                          <CardDescription>
                            Current access level and account state.
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div className="grid gap-3 sm:grid-cols-2">
                            <DetailField
                              label="Role"
                              value={
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    "capitalize",
                                    ROLE_COLORS[detail.role],
                                  )}
                                >
                                  {detail.role.toLowerCase()}
                                </Badge>
                              }
                            />
                            <DetailField
                              label="Status"
                              value={
                                <span className="inline-flex items-center gap-1.5">
                                  {STATUS_META[detail.status].icon}
                                  {STATUS_META[detail.status].label}
                                </span>
                              }
                            />
                          </div>
                          <Separator />
                          <div className="space-y-3">
                            {[
                              ["Account active", detail.status === "ACTIVE"],
                              ["Email verified", !!detail.emailVerifiedAt],
                              [
                                "Temporary password cleared",
                                !detail.mustChangePassword,
                              ],
                            ].map(([label, checked]) => (
                              <div
                                key={String(label)}
                                className="flex items-center justify-between rounded-2xl border bg-muted/25 px-3 py-2"
                              >
                                <Label className="text-sm">{label}</Label>
                                <Switch checked={Boolean(checked)} disabled />
                              </div>
                            ))}
                          </div>
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="activity" className="mt-4 space-y-4">
                      <Card>
                        <CardHeader>
                          <CardTitle className="flex items-center gap-2">
                            <Activity className="size-4" />
                            Login activity
                          </CardTitle>
                          <CardDescription>
                            Latest account timestamps and network context.
                          </CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <DetailField
                            label="Last login"
                            icon={<CalendarDays className="size-3.5" />}
                            value={
                              detail.lastLoginAt
                                ? new Date(detail.lastLoginAt).toLocaleString()
                                : "Never"
                            }
                          />
                          <DetailField
                            label="Last login IP"
                            value={detail.lastLoginIp ?? "—"}
                          />
                          <DetailField
                            label="Created"
                            value={new Date(detail.createdAt).toLocaleString()}
                          />
                          <DetailField
                            label="Updated"
                            value={new Date(detail.updatedAt).toLocaleString()}
                          />
                        </CardContent>
                      </Card>
                    </TabsContent>
                  </Tabs>
                </div>
              </ScrollArea>

              <SheetFooter className="border-t bg-background p-4">
                <div className="flex w-full gap-2">
                  {detail.status === "ACTIVE" && (
                    <Button
                      variant="outline"
                      className="flex-1 text-orange-600"
                      disabled={busyId === detail.id}
                      onClick={() => changeStatus(detail.id, "SUSPENDED")}
                    >
                      <ShieldBan className="size-4" /> Suspend
                    </Button>
                  )}
                  {detail.status === "SUSPENDED" && (
                    <Button
                      variant="outline"
                      className="flex-1 text-green-600"
                      disabled={busyId === detail.id}
                      onClick={() => changeStatus(detail.id, "ACTIVE")}
                    >
                      <ShieldCheck className="size-4" /> Reactivate
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    className="flex-1 text-destructive"
                    disabled={currentUser?.id === detail.id}
                    onClick={() => {
                      const target = {
                        id: detail.id,
                        email: detail.email,
                        role: detail.role,
                        status: detail.status,
                        profile: detail.profile,
                        createdAt: detail.createdAt,
                      };
                      if (detail.status === "DELETED")
                        setHardDeleteTarget(target);
                      else setDeleteTarget(target);
                    }}
                  >
                    <Trash2 className="size-4" />
                    {detail.status === "DELETED" ? "Delete forever" : "Delete"}
                  </Button>
                </div>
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
            <DialogDescription>
              Send an invitation email with a secure link.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {inviteError ? (
              <Alert
                variant="destructive"
                className="border-destructive/30 bg-destructive/10"
              >
                <AlertCircle className="size-4" />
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
              <Select
                value={inviteRole}
                onValueChange={(v) => setInviteRole(v as UserRole)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ADMIN">Admin</SelectItem>
                  <SelectItem value="PENTESTER">Pentester</SelectItem>
                  <SelectItem value="VIEWER">Viewer</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setInviteOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={sendInvite}
              disabled={inviteBusy || !inviteEmail.trim()}
            >
              {inviteBusy ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Sending…
                </>
              ) : (
                "Send invitation"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete user?</AlertDialogTitle>
            <AlertDialogDescription>
              This soft-deletes {deleteTarget?.email} and revokes all their
              active sessions. They will no longer be able to sign in.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white"
              onClick={confirmDelete}
            >
              Delete user
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent delete confirm */}
      <AlertDialog
        open={!!hardDeleteTarget}
        onOpenChange={(o) => !o && setHardDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete user forever?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes {hardDeleteTarget?.email} and related
              profile/session records from the database. This action is only
              available because the user is already soft-deleted, and it cannot
              be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            After this, the same email address can be invited again.
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white"
              onClick={confirmHardDelete}
            >
              Delete forever
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Bulk action confirm */}
      <AlertDialog
        open={!!bulkConfirm}
        onOpenChange={(o) => !o && setBulkConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {bulkConfirm?.type === "hardDelete"
                ? "Permanently delete selected users?"
                : bulkConfirm?.type === "delete"
                  ? "Delete selected users?"
                  : "Suspend selected users?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {bulkConfirm?.type === "hardDelete"
                ? `This permanently removes ${bulkConfirm.users.length} user(s) and all their data from the database. This cannot be undone.`
                : bulkConfirm?.type === "delete"
                  ? `This soft-deletes ${bulkConfirm.users.length} selected user(s) and revokes their active sessions.`
                  : `This suspends ${bulkConfirm?.users.length ?? 0} active selected user(s). They will not be able to sign in until reactivated.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {bulkConfirm?.type === "suspend" ? (
            <div className="flex items-start gap-2 rounded-2xl border border-orange-500/30 bg-orange-500/10 px-3 py-2 text-sm text-orange-700">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <p>All active sessions will be immediately revoked.</p>
            </div>
          ) : bulkConfirm?.type === "hardDelete" ? (
            <div className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <p>
                All records (profile, sessions, invitations) will be erased.
                Email addresses become available for re-invite.
              </p>
            </div>
          ) : null}
          <div className="max-h-40 overflow-y-auto rounded-2xl border bg-muted/30 p-2">
            <div className="space-y-1">
              {bulkConfirm?.users.map((user) => (
                <div
                  key={user.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-background px-3 py-2 text-sm"
                >
                  <span className="truncate">{user.email}</span>
                  <Badge variant="outline" className="shrink-0 rounded-xl">
                    {user.role.toLowerCase()}
                  </Badge>
                </div>
              ))}
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkBusy}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={bulkBusy}
              className={cn(
                bulkConfirm?.type === "delete" ||
                  bulkConfirm?.type === "hardDelete"
                  ? "bg-destructive text-white"
                  : "bg-orange-600 text-white hover:bg-orange-700",
              )}
              onClick={(event) => {
                event.preventDefault();
                void confirmBulkAction();
              }}
            >
              {bulkBusy ? (
                <>
                  <Loader2 className="size-4 animate-spin" />
                  Working…
                </>
              ) : bulkConfirm?.type === "hardDelete" ? (
                "Delete forever"
              ) : bulkConfirm?.type === "delete" ? (
                "Delete users"
              ) : (
                "Suspend users"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export default function UsersPage() {
  return (
    <RequireAdmin>
      <UsersPageInner />
    </RequireAdmin>
  );
}
