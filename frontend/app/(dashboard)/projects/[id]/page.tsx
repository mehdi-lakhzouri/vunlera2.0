"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Activity,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarDays,
  Clock,
  Edit,
  Eye,
  EyeOff,
  FileText,
  FolderKanban,
  Loader2,
  MoreHorizontal,
  ShieldX,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError, resolveAssetUrl } from "@/lib/api/client";
import { adminUsersApi, projectsApi } from "@/lib/api/endpoints";
import type { AdminUserDetail, ProjectDetail, UserRole } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-context";
import {
  PROJECT_PRIORITY_BADGE,
  PROJECT_ROLE_BADGE,
  PROJECT_STATUS_BADGE,
  PROJECT_VISIBILITY_BADGE,
} from "@/lib/projects/ui";
import { cn } from "@/lib/utils";
import { ProjectActivityPanel } from "@/components/projects/project-activity-panel";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
import { ProjectMembersPanel } from "@/components/projects/project-members-panel";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

type ProjectTab = "overview" | "members" | "activity";
type ProjectAction = "archive" | "restore" | "visibility";

const PROJECT_NAV: {
  value: ProjectTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { value: "overview", label: "Overview", icon: FileText },
  { value: "members", label: "Members", icon: Users },
  { value: "activity", label: "Activity", icon: Activity },
];

const USER_ROLE_BADGE: Record<UserRole, string> = {
  ADMIN: "bg-red-500/10 text-red-600 border-red-500/30",
  PENTESTER: "bg-blue-500/10 text-blue-600 border-blue-500/30",
  VIEWER: "bg-muted text-muted-foreground border-border",
};

export default function ProjectDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const router = useRouter();
  const { isAdmin } = useAuth();

  const [project, setProject] = React.useState<ProjectDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [errorCode, setErrorCode] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [activeTab, setActiveTab] = React.useState<ProjectTab>("overview");
  const [formOpen, setFormOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [actionConfirm, setActionConfirm] = React.useState<ProjectAction | null>(null);
  const [userDetail, setUserDetail] = React.useState<AdminUserDetail | null>(null);
  const [userDetailId, setUserDetailId] = React.useState<string | null>(null);
  const [userDetailLoading, setUserDetailLoading] = React.useState(false);

  const load = React.useCallback(async () => {
    setLoading(true);
    setErrorCode(null);
    try {
      const { data } = await projectsApi.detail(id);
      setProject(data);
    } catch (e) {
      setErrorCode(e instanceof ApiError ? e.code : "INTERNAL_SERVER_ERROR");
    } finally {
      setLoading(false);
    }
  }, [id]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function runAction(
    action: () => Promise<unknown>,
    successMsg: string,
    options: { reload?: boolean } = {},
  ): Promise<boolean> {
    setBusy(true);
    try {
      await action();
      toast.success(successMsg);
      if (options.reload !== false) await load();
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action failed.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function confirmProjectAction() {
    if (!project || !actionConfirm) return;
    const nextVisibility = project.visibility === "PRIVATE" ? "INTERNAL" : "PRIVATE";
    const succeeded =
      actionConfirm === "archive"
        ? await runAction(() => projectsApi.archive(project.id), "Project archived.")
        : actionConfirm === "restore"
          ? await runAction(() => projectsApi.restore(project.id), "Project restored.")
          : await runAction(
              () => projectsApi.setVisibility(project.id, nextVisibility),
              `Visibility set to ${nextVisibility.toLowerCase()}.`,
            );

    if (succeeded) setActionConfirm(null);
  }

  async function confirmDelete() {
    if (!project) return;
    const succeeded = await runAction(
      () => projectsApi.remove(project.id),
      "Project deleted.",
      { reload: false },
    );
    if (succeeded) router.replace("/projects");
  }

  async function openUserDetail(userId: string) {
    if (!isAdmin) return;
    setUserDetailId(userId);
    setUserDetail(null);
    setUserDetailLoading(true);
    try {
      const { data } = await adminUsersApi.detail(userId);
      setUserDetail(data);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to load user.");
      setUserDetailId(null);
      setUserDetail(null);
    } finally {
      setUserDetailLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-40 w-full rounded-3xl" />
        <div className="grid gap-6 xl:grid-cols-[17rem_minmax(0,1fr)]">
          <Skeleton className="hidden h-72 w-full rounded-3xl xl:block" />
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 w-full rounded-2xl" />
              ))}
            </div>
            <Skeleton className="h-72 w-full rounded-3xl" />
          </div>
        </div>
      </div>
    );
  }

  if (errorCode || !project) {
    const denied = errorCode === "PROJECT_ACCESS_DENIED";
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
          <ShieldX className="size-6" />
        </span>
        <h2 className="text-lg font-semibold">
          {denied ? "You don't have access to this project" : "Project not found"}
        </h2>
        <p className="max-w-sm text-sm text-muted-foreground">
          {denied
            ? "Only admins and active project members can view this project."
            : "This project may have been deleted or never existed."}
        </p>
        <Button variant="outline" asChild>
          <Link href="/projects">
            <ArrowLeft className="size-4" /> Back to projects
          </Link>
        </Button>
      </div>
    );
  }

  const archived = project.status === "ARCHIVED";
  const nextVisibility = project.visibility === "PRIVATE" ? "INTERNAL" : "PRIVATE";
  const actionCopy = getActionCopy(actionConfirm, project.name, nextVisibility);
  const ownerName = project.owner?.displayName ?? project.ownerId;
  const createdByName = project.createdByUser?.displayName ?? project.createdBy;

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-3xl border bg-card shadow-sm ring-1 ring-foreground/5 dark:ring-foreground/10">
        <div className="border-b bg-muted/25 p-5 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0 space-y-4">
              <Button variant="ghost" size="sm" asChild className="-ml-2 w-fit">
                <Link href="/projects">
                  <ArrowLeft className="size-4" />
                  Projects
                </Link>
              </Button>
              <div className="flex items-start gap-4">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                  <FolderKanban className="size-6" />
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="truncate text-2xl font-semibold">{project.name}</h1>
                    {project.projectRole ? (
                      <Badge
                        variant="outline"
                        className={cn("capitalize", PROJECT_ROLE_BADGE[project.projectRole])}
                      >
                        {project.projectRole.toLowerCase()}
                      </Badge>
                    ) : null}
                  </div>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">{project.slug}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_STATUS_BADGE[project.status])}>
                      {project.status.toLowerCase()}
                    </Badge>
                    <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_VISIBILITY_BADGE[project.visibility])}>
                      {project.visibility.toLowerCase()}
                    </Badge>
                    <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_PRIORITY_BADGE[project.priority])}>
                      {project.priority.toLowerCase()}
                    </Badge>
                  </div>
                </div>
              </div>
            </div>

            {isAdmin ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" disabled={archived || busy} onClick={() => setFormOpen(true)}>
                  <Edit className="size-4" /> Edit
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="icon-sm" disabled={busy}>
                      {busy ? <Loader2 className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem disabled={archived} onSelect={() => setActionConfirm("visibility")}>
                      {nextVisibility === "INTERNAL" ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                      Make {nextVisibility.toLowerCase()}
                    </DropdownMenuItem>
                    {archived ? (
                      <DropdownMenuItem onSelect={() => setActionConfirm("restore")}>
                        <ArchiveRestore className="size-4" /> Restore
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem onSelect={() => setActionConfirm("archive")}>
                        <Archive className="size-4" /> Archive
                      </DropdownMenuItem>
                    )}
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onSelect={() => setDeleteOpen(true)}
                    >
                      <Trash2 className="size-4" /> Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : null}
          </div>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4">
          <ProjectMetric icon={<Users className="size-4" />} label="Members" value={String(project.memberCount)} />
          <ProjectMetric
            icon={<User className="size-4" />}
            label="Owner"
            value={
              <OwnerValue
                name={ownerName}
                id={project.owner?.id ?? project.ownerId}
                canOpen={isAdmin}
                onOpen={() => void openUserDetail(project.owner?.id ?? project.ownerId)}
              />
            }
          />
          <ProjectMetric icon={<CalendarDays className="size-4" />} label="Created" value={formatDate(project.createdAt)} />
          <ProjectMetric icon={<Clock className="size-4" />} label="Updated" value={formatDate(project.updatedAt)} />
        </div>
      </section>

      {archived ? (
        <Alert className="border-orange-500/30 bg-orange-500/10">
          <Archive className="size-4" />
          <AlertTitle>This project is archived</AlertTitle>
          <AlertDescription>
            It is read-only. Restore it to edit details or add members.
          </AlertDescription>
        </Alert>
      ) : null}

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as ProjectTab)}>
        <TabsList className="grid h-9 w-full grid-cols-3 xl:hidden">
          {PROJECT_NAV.map((item) => (
            <TabsTrigger key={item.value} value={item.value}>
              <item.icon className="size-4" />
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="grid gap-6 xl:grid-cols-[17rem_minmax(0,1fr)]">
          <aside className="hidden xl:block">
            <div className="sticky top-20 space-y-4">
              <nav className="rounded-3xl border bg-card p-2 shadow-sm">
                {PROJECT_NAV.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setActiveTab(item.value)}
                    className={cn(
                      "flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-left text-sm transition-colors hover:bg-muted",
                      activeTab === item.value
                        ? "bg-primary text-primary-foreground hover:bg-primary"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <item.icon className="size-4" />
                    {item.label}
                  </button>
                ))}
              </nav>

              <div className="rounded-3xl border bg-card p-4 text-sm shadow-sm">
                <p className="font-medium">Project access</p>
                <Separator className="my-3" />
                <div className="space-y-2 text-muted-foreground">
                  <div className="flex items-center justify-between gap-3">
                    <span>Status</span>
                    <span className="font-medium capitalize text-foreground">{project.status.toLowerCase()}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Visibility</span>
                    <span className="font-medium capitalize text-foreground">{project.visibility.toLowerCase()}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Your role</span>
                    <span className="font-medium capitalize text-foreground">
                      {project.projectRole?.toLowerCase() ?? (isAdmin ? "admin" : "viewer")}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </aside>

          <div className="min-w-0">
            <TabsContent value="overview" className="mt-0 space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle>Project brief</CardTitle>
                  <CardDescription>Scope, ownership, and operating state.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">Description</p>
                    <p className="text-sm leading-6">
                      {project.description || (
                        <span className="text-muted-foreground">No description provided.</span>
                      )}
                    </p>
                  </div>
                  <Separator />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <DetailField label="Created by" value={createdByName} />
                    <DetailField
                      label="Owner"
                      value={
                        <OwnerValue
                          name={ownerName}
                          id={project.owner?.id ?? project.ownerId}
                          canOpen={isAdmin}
                          onOpen={() => void openUserDetail(project.owner?.id ?? project.ownerId)}
                        />
                      }
                    />
                    <DetailField label="Archived at" value={project.archivedAt ? formatDateTime(project.archivedAt) : "Not archived"} />
                    <DetailField label="Restored at" value={project.restoredAt ? formatDateTime(project.restoredAt) : "Not restored"} />
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="members" className="mt-0">
              <ProjectMembersPanel
                projectId={project.id}
                canManage={isAdmin}
                addingDisabled={archived}
                onChanged={() => void load()}
              />
            </TabsContent>

            <TabsContent value="activity" className="mt-0">
              <ProjectActivityPanel projectId={project.id} />
            </TabsContent>
          </div>
        </div>
      </Tabs>

      <Sheet
        open={!!userDetailId}
        onOpenChange={(open) => {
          if (!open) {
            setUserDetailId(null);
            setUserDetail(null);
            setUserDetailLoading(false);
          }
        }}
      >
        <SheetContent className="h-dvh w-full overflow-hidden p-0 sm:max-w-xl">
          {userDetailLoading || !userDetail ? (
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
                    {resolveAssetUrl(userDetail.profile?.avatarUrl) ? (
                      <AvatarImage src={resolveAssetUrl(userDetail.profile?.avatarUrl)!} alt="" />
                    ) : null}
                    <AvatarFallback className="rounded-2xl bg-primary/10 text-base font-semibold text-primary">
                      {initialsOfUser(userDetail)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="truncate text-xl">
                        {displayNameOfUser(userDetail)}
                      </SheetTitle>
                      <Badge variant="outline" className={cn("capitalize", USER_ROLE_BADGE[userDetail.role])}>
                        {userDetail.role.toLowerCase()}
                      </Badge>
                    </div>
                    <SheetDescription className="mt-1 truncate">
                      {userDetail.email}
                    </SheetDescription>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="rounded-xl capitalize">
                        {userDetail.status.toLowerCase()}
                      </Badge>
                      <Badge variant={userDetail.emailVerifiedAt ? "secondary" : "outline"} className="rounded-xl">
                        {userDetail.emailVerifiedAt ? "verified email" : "email not verified"}
                      </Badge>
                    </div>
                  </div>
                </div>
              </SheetHeader>

              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="space-y-4 p-6">
                  <Card>
                    <CardHeader>
                      <CardTitle>Identity</CardTitle>
                      <CardDescription>Read-only user profile data from the database.</CardDescription>
                    </CardHeader>
                    <CardContent className="grid gap-3 sm:grid-cols-2">
                      <DetailField label="First name" value={userDetail.profile?.firstName ?? "—"} />
                      <DetailField label="Last name" value={userDetail.profile?.lastName ?? "—"} />
                      <div className="sm:col-span-2">
                        <DetailField label="Display name" value={displayNameOfUser(userDetail)} />
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader>
                      <CardTitle>Activity</CardTitle>
                      <CardDescription>Latest account timestamps and network context.</CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <DetailField label="Last login" value={userDetail.lastLoginAt ? formatDateTime(userDetail.lastLoginAt) : "Never"} />
                      <DetailField label="Last login IP" value={userDetail.lastLoginIp ?? "—"} />
                      <DetailField label="Created" value={formatDateTime(userDetail.createdAt)} />
                      <DetailField label="Updated" value={formatDateTime(userDetail.updatedAt)} />
                    </CardContent>
                  </Card>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>

      <ProjectFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        initial={{
          id: project.id,
          name: project.name,
          description: project.description,
          visibility: project.visibility,
          priority: project.priority,
        }}
        onSaved={() => void load()}
      />

      <ConfirmDialog
        open={!!actionConfirm}
        onOpenChange={(open) => !open && setActionConfirm(null)}
        title={actionCopy.title}
        description={actionCopy.description}
        confirmLabel={busy ? "Working..." : actionCopy.confirmLabel}
        destructive={actionConfirm === "archive"}
        onConfirm={() => void confirmProjectAction()}
      />

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={`Delete "${project.name}"?`}
        description="This soft-deletes the project and removes it from all lists. You will be returned to the project table after deletion."
        confirmLabel={busy ? "Deleting..." : "Delete project"}
        destructive
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

function ProjectMetric({
  icon,
  label,
  value,
  mono,
}: {
  icon: React.ReactNode;
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-background/65 p-3 shadow-sm">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className={cn("mt-2 truncate text-sm font-semibold", mono && "font-mono text-xs")}>{value}</div>
    </div>
  );
}

function OwnerValue({
  name,
  id,
  canOpen,
  onOpen,
}: {
  name: string;
  id: string;
  canOpen: boolean;
  onOpen: () => void;
}) {
  if (!canOpen) {
    return <span className="truncate">{name}</span>;
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      className="block max-w-full truncate text-left underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
      title={id}
    >
      {name}
    </button>
  );
}

function DetailField({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-muted/25 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className={cn("mt-1 truncate text-sm font-medium", mono && "font-mono text-xs")}>{value}</div>
    </div>
  );
}

function getActionCopy(
  action: ProjectAction | null,
  projectName: string,
  nextVisibility: "PRIVATE" | "INTERNAL",
) {
  if (action === "restore") {
    return {
      title: `Restore "${projectName}"?`,
      description: "The project becomes active again and members are notified.",
      confirmLabel: "Restore project",
    };
  }

  if (action === "visibility") {
    return {
      title: `Make "${projectName}" ${nextVisibility.toLowerCase()}?`,
      description:
        nextVisibility === "INTERNAL"
          ? "Internal projects are visible to authenticated users for awareness. Member-only sections remain protected."
          : "Private projects are visible only to admins and active project members.",
      confirmLabel: `Make ${nextVisibility.toLowerCase()}`,
    };
  }

  return {
    title: `Archive "${projectName}"?`,
    description: "Archived projects become read-only. Members are notified. You can restore it later.",
    confirmLabel: "Archive project",
  };
}

function formatDate(value: string) {
  return new Date(value).toLocaleDateString();
}

function formatDateTime(value: string) {
  return new Date(value).toLocaleString();
}

function initialsOfUser(user: AdminUserDetail): string {
  const profileInitials = [
    user.profile?.firstName?.trim()[0],
    user.profile?.lastName?.trim()[0],
  ]
    .filter(Boolean)
    .join("");

  if (profileInitials) return profileInitials.toUpperCase();
  return initialsFromWords(displayNameOfUser(user));
}

function displayNameOfUser(user: AdminUserDetail): string {
  const displayName = user.profile?.displayName?.trim();
  if (displayName) return displayName;

  const fullName = [user.profile?.firstName, user.profile?.lastName]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");

  return fullName || user.email;
}

function initialsFromWords(value: string): string {
  const words = value.trim().split(/[\s._+-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  }

  return (words[0] ?? value).slice(0, 2).toUpperCase();
}
