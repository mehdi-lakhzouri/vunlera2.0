"use client";

import * as React from "react";
import Link from "next/link";
import {
  Archive,
  ArchiveRestore,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock,
  Edit,
  ExternalLink,
  Eye,
  FolderKanban,
  LayoutGrid,
  Loader2,
  MoreHorizontal,
  Plus,
  Search,
  Table2,
  Trash2,
  User,
  Users,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { projectsApi } from "@/lib/api/endpoints";
import type {
  ProjectDetail,
  ProjectListItem,
  ProjectMember,
  ProjectPriority,
  ProjectStatus,
} from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-context";
import {
  PROJECT_PRIORITY_BADGE,
  PROJECT_ROLE_BADGE,
  PROJECT_STATUS_BADGE,
  PROJECT_VISIBILITY_BADGE,
} from "@/lib/projects/ui";
import { cn } from "@/lib/utils";
import { ProjectFormDialog } from "@/components/projects/project-form-dialog";
import type { ColumnDef } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

interface ProjectMemberPreview {
  count: number | null;
  members: ProjectMember[];
}

type ProjectViewMode = "table" | "cards";

export default function ProjectsPage() {
  const { isAdmin } = useAuth();
  const [rows, setRows] = React.useState<ProjectListItem[]>([]);
  const [memberPreviews, setMemberPreviews] = React.useState<Record<string, ProjectMemberPreview>>({});
  const [loading, setLoading] = React.useState(true);
  const [query, setQuery] = React.useState("");
  const [viewMode, setViewMode] = React.useState<ProjectViewMode>("table");
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [priorityFilter, setPriorityFilter] = React.useState<string>("all");
  const [busyId, setBusyId] = React.useState<string | null>(null);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editInitial, setEditInitial] = React.useState<
    React.ComponentProps<typeof ProjectFormDialog>["initial"] | undefined
  >(undefined);

  const [archiveTarget, setArchiveTarget] = React.useState<ProjectListItem | null>(null);
  const [restoreTarget, setRestoreTarget] = React.useState<ProjectListItem | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<ProjectListItem | null>(null);
  const [detail, setDetail] = React.useState<ProjectDetail | null>(null);
  const [detailId, setDetailId] = React.useState<string | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [bulkConfirm, setBulkConfirm] = React.useState<{
    type: "archive" | "delete";
    projects: ProjectListItem[];
  } | null>(null);
  const [bulkBusy, setBulkBusy] = React.useState(false);

  const loadMemberPreviews = React.useCallback(async (projects: ProjectListItem[]) => {
    if (projects.length === 0) {
      setMemberPreviews({});
      return;
    }

    const entries = await Promise.all(
      projects.map(async (project) => {
        try {
          const result = await projectsApi.members.list(project.id, {
            status: "ACTIVE",
            limit: 4,
          });
          return [
            project.id,
            {
              count: result.pagination?.totalItems ?? result.data.length,
              members: result.data,
            },
          ] as const;
        } catch {
          return [
            project.id,
            {
              count: null,
              members: [],
            },
          ] as const;
        }
      }),
    );

    setMemberPreviews(Object.fromEntries(entries));
  }, []);

  const load = React.useCallback(async () => {
    setLoading(true);
    setMemberPreviews({});
    try {
      const { data } = await projectsApi.list({
        status: statusFilter === "all" ? undefined : (statusFilter as ProjectStatus),
        priority: priorityFilter === "all" ? undefined : (priorityFilter as ProjectPriority),
        limit: 100,
      });
      setRows(data);
      void loadMemberPreviews(data);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to load projects.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, loadMemberPreviews]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const filteredRows = React.useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) return rows;

    return rows.filter((project) =>
      [
        project.name,
        project.slug,
        project.status,
        project.visibility,
        project.priority,
        project.projectRole ?? "",
      ]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
    );
  }, [query, rows]);

  function openCreate() {
    setEditInitial(undefined);
    setFormOpen(true);
  }

  async function openEdit(project: ProjectListItem) {
    setBusyId(project.id);
    try {
      const { data } = await projectsApi.detail(project.id);
      setEditInitial({
        id: data.id,
        name: data.name,
        description: data.description,
        visibility: data.visibility,
        priority: data.priority,
      });
      setFormOpen(true);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to open project.");
    } finally {
      setBusyId(null);
    }
  }

  async function openDetail(id: string) {
    setDetailId(id);
    setDetail(null);
    setDetailLoading(true);
    try {
      const { data } = await projectsApi.detail(id);
      setDetail(data);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Failed to load project.");
      setDetailId(null);
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }

  function openEditFromDetail(project: ProjectDetail) {
    setEditInitial({
      id: project.id,
      name: project.name,
      description: project.description,
      visibility: project.visibility,
      priority: project.priority,
    });
    setFormOpen(true);
  }

  async function confirmArchive() {
    if (!archiveTarget) return;
    const target = archiveTarget;
    const succeeded = await runLifecycle(target.id, () => projectsApi.archive(target.id), "Project archived.");
    setArchiveTarget(null);
    if (succeeded && detailId === target.id) await openDetail(target.id);
  }
  async function confirmRestore() {
    if (!restoreTarget) return;
    const target = restoreTarget;
    const succeeded = await runLifecycle(target.id, () => projectsApi.restore(target.id), "Project restored.");
    setRestoreTarget(null);
    if (succeeded && detailId === target.id) await openDetail(target.id);
  }
  async function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    const succeeded = await runLifecycle(target.id, () => projectsApi.remove(target.id), "Project deleted.");
    setDeleteTarget(null);
    if (succeeded && detailId === target.id) {
      setDetailId(null);
      setDetail(null);
    }
  }

  async function confirmBulkAction() {
    if (!bulkConfirm) return;
    setBulkBusy(true);
    try {
      const results = await Promise.allSettled(
        bulkConfirm.projects.map((project) =>
          bulkConfirm.type === "archive"
            ? projectsApi.archive(project.id)
            : projectsApi.remove(project.id),
        ),
      );
      const successCount = results.filter((result) => result.status === "fulfilled").length;
      const failCount = results.length - successCount;
      if (successCount > 0) {
        toast.success(
          bulkConfirm.type === "archive"
            ? `Archived ${successCount} project(s).`
            : `Deleted ${successCount} project(s).`,
        );
      }
      if (failCount > 0) {
        toast.error(`${failCount} project action(s) failed.`);
      }
      setBulkConfirm(null);
      await load();
    } finally {
      setBulkBusy(false);
    }
  }

  async function runLifecycle(id: string, action: () => Promise<unknown>, successMsg: string): Promise<boolean> {
    setBusyId(id);
    try {
      await action();
      toast.success(successMsg);
      await load();
      return true;
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Action failed.");
      return false;
    } finally {
      setBusyId(null);
    }
  }

  const columns: ColumnDef<ProjectListItem>[] = [
    ...(isAdmin
      ? [
          {
            id: "select",
            header: ({ table }) => (
              <div data-no-row-click>
                <Checkbox
                  aria-label="Select all"
                  checked={table.getIsAllPageRowsSelected()}
                  onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)}
                />
              </div>
            ),
            enableSorting: false,
            enableHiding: false,
            cell: ({ row }) => (
              <div data-no-row-click>
                <Checkbox
                  aria-label="Select row"
                  checked={row.getIsSelected()}
                  onCheckedChange={(v) => row.toggleSelected(!!v)}
                />
              </div>
            ),
          } as ColumnDef<ProjectListItem>,
        ]
      : []),
    {
      accessorKey: "name",
      header: "Project",
      cell: ({ row }) => (
        <div className="min-w-0">
          <Link
            href={`/projects/${row.original.id}`}
            data-no-row-click
            className="block truncate text-sm font-medium hover:underline"
          >
            {row.original.name}
          </Link>
          <p className="truncate font-mono text-xs text-muted-foreground">{row.original.slug}</p>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_STATUS_BADGE[row.original.status])}>
          {row.original.status.toLowerCase()}
        </Badge>
      ),
    },
    {
      accessorKey: "visibility",
      header: "Visibility",
      cell: ({ row }) => (
        <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_VISIBILITY_BADGE[row.original.visibility])}>
          {row.original.visibility.toLowerCase()}
        </Badge>
      ),
    },
    {
      accessorKey: "priority",
      header: "Priority",
      cell: ({ row }) => (
        <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_PRIORITY_BADGE[row.original.priority])}>
          {row.original.priority.toLowerCase()}
        </Badge>
      ),
    },
    {
      id: "members",
      header: "Members",
      enableSorting: false,
      cell: ({ row }) => {
        const preview = memberPreviews[row.original.id];
        return (
          <div className="flex items-center gap-3">
            <span className="w-6 text-sm font-medium tabular-nums">
              {preview?.count ?? "—"}
            </span>
            <div className="flex -space-x-2">
              {(preview?.members ?? []).slice(0, 4).map((member) => (
                <Avatar key={member.id} className="size-7 border-2 border-background">
                  <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                    {initials(member.user.displayName)}
                  </AvatarFallback>
                </Avatar>
              ))}
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "updatedAt",
      header: "Updated",
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {new Date(row.original.updatedAt).toLocaleDateString()}
        </span>
      ),
    },
    ...(isAdmin
      ? [
          {
            id: "actions",
            enableHiding: false,
            cell: ({ row }) => {
              const p = row.original;
              return (
                <div
                  data-no-row-click
                  className="text-right"
                  onClick={(event) => event.stopPropagation()}
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" disabled={busyId === p.id}>
                        {busyId === p.id ? (
                          <Loader2 className="size-4 animate-spin" />
                        ) : (
                          <MoreHorizontal className="size-4" />
                        )}
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem asChild>
                        <Link href={`/projects/${p.id}`} className="flex items-center gap-2">
                          <ExternalLink className="size-4" /> Open workspace
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => openDetail(p.id)}>
                        <Eye className="size-4" /> View details
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={p.status === "ARCHIVED"}
                        onSelect={() => openEdit(p)}
                      >
                        <Edit className="size-4" /> Edit
                      </DropdownMenuItem>
                      {p.status === "ARCHIVED" ? (
                        <DropdownMenuItem onSelect={() => setRestoreTarget(p)}>
                          <ArchiveRestore className="size-4" /> Restore
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onSelect={() => setArchiveTarget(p)}>
                          <Archive className="size-4" /> Archive
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        className="text-destructive focus:text-destructive"
                        onSelect={() => setDeleteTarget(p)}
                      >
                        <Trash2 className="size-4" /> Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              );
            },
          } as ColumnDef<ProjectListItem>,
        ]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {isAdmin
              ? "Create and manage security testing projects and their members."
              : "Projects you can access."}
          </p>
        </div>
        {isAdmin && (
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-4" /> New project
          </Button>
        )}
      </div>

      <Card className="animate-fade-in-up bg-card/80 shadow-sm">
        <CardContent className="p-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search projects by name, slug, status..."
                className="h-10 pl-9"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-10 w-[138px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="DRAFT">Draft</SelectItem>
                  <SelectItem value="ARCHIVED">Archived</SelectItem>
                </SelectContent>
              </Select>
              <Select value={priorityFilter} onValueChange={setPriorityFilter}>
                <SelectTrigger className="h-10 w-[142px]">
                  <SelectValue placeholder="Priority" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All priorities</SelectItem>
                  <SelectItem value="LOW">Low</SelectItem>
                  <SelectItem value="MEDIUM">Medium</SelectItem>
                  <SelectItem value="HIGH">High</SelectItem>
                  <SelectItem value="CRITICAL">Critical</SelectItem>
                </SelectContent>
              </Select>
              <ToggleGroup
                type="single"
                value={viewMode}
                onValueChange={(value) => {
                  if (value) setViewMode(value as ProjectViewMode);
                }}
                variant="outline"
                size="sm"
                spacing={0}
                aria-label="Projects view"
                className="rounded-2xl"
              >
                <ToggleGroupItem value="table" aria-label="Table view" className="h-10 gap-1.5">
                  <Table2 className="size-4" />
                  <span className="hidden sm:inline">Table</span>
                </ToggleGroupItem>
                <ToggleGroupItem value="cards" aria-label="Cards view" className="h-10 gap-1.5">
                  <LayoutGrid className="size-4" />
                  <span className="hidden sm:inline">Cards</span>
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <span>
              {loading
                ? "Loading projects..."
                : `${filteredRows.length} of ${rows.length} project(s)`}
            </span>
            <span className="hidden sm:inline">
              {viewMode === "table"
                ? "Table view keeps sorting, columns, and bulk actions."
                : "Cards view is optimized for scanning project status."}
            </span>
          </div>
        </CardContent>
      </Card>

      {viewMode === "table" ? (
        <DataTable
          columns={columns}
          data={filteredRows}
          getRowId={(p) => p.id}
          loading={loading}
          emptyType="projects"
          onRowClick={(p) => void openDetail(p.id)}
          bulkActions={
            isAdmin
              ? (selected) => {
                  const archivable = selected.filter((p) => p.status !== "ARCHIVED");
                  return (
                    <div className="flex items-center gap-2 rounded-2xl border bg-background px-2 py-1 shadow-sm">
                      <Badge variant="secondary" className="rounded-xl">
                        {selected.length} selected
                      </Badge>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8"
                        disabled={archivable.length === 0 || bulkBusy}
                        onClick={() => setBulkConfirm({ type: "archive", projects: archivable })}
                      >
                        <Archive className="size-4" /> Archive
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 text-destructive"
                        disabled={bulkBusy}
                        onClick={() => setBulkConfirm({ type: "delete", projects: selected })}
                      >
                        <Trash2 className="size-4" /> Delete
                      </Button>
                    </div>
                  );
                }
              : undefined
          }
        />
      ) : (
        <ProjectCardsView
          projects={filteredRows}
          loading={loading}
          isAdmin={isAdmin}
          busyId={busyId}
          memberPreviews={memberPreviews}
          onOpenDetail={openDetail}
          onEdit={openEdit}
          onArchive={setArchiveTarget}
          onRestore={setRestoreTarget}
          onDelete={setDeleteTarget}
        />
      )}

      {!isAdmin && rows.length > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Users className="size-3.5" /> You can open projects you are assigned to. Internal projects are listed for awareness.
        </p>
      )}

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
                <SheetTitle>Project details</SheetTitle>
                <SheetDescription>Loading…</SheetDescription>
              </SheetHeader>
              <Skeleton className="h-20 w-full rounded-2xl" />
              <Skeleton className="h-44 w-full rounded-2xl" />
            </div>
          ) : (
            <>
              <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
                <div className="flex items-start gap-4">
                  <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                    <FolderKanban className="size-7" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <SheetTitle className="truncate text-xl">{detail.name}</SheetTitle>
                      {detail.projectRole ? (
                        <Badge
                          variant="outline"
                          className={cn("capitalize", PROJECT_ROLE_BADGE[detail.projectRole])}
                        >
                          {detail.projectRole.toLowerCase()}
                        </Badge>
                      ) : null}
                    </div>
                    <SheetDescription className="mt-1 truncate font-mono text-xs">
                      {detail.slug}
                    </SheetDescription>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_STATUS_BADGE[detail.status])}>
                        {detail.status.toLowerCase()}
                      </Badge>
                      <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_VISIBILITY_BADGE[detail.visibility])}>
                        {detail.visibility.toLowerCase()}
                      </Badge>
                      <Badge variant="outline" className={cn("text-xs capitalize", PROJECT_PRIORITY_BADGE[detail.priority])}>
                        {detail.priority.toLowerCase()}
                      </Badge>
                    </div>
                  </div>
                </div>
              </SheetHeader>

              <div className="min-h-0 flex-1 overflow-y-auto">
                <div className="space-y-5 p-6">
                  {detail.status === "ARCHIVED" ? (
                    <div className="rounded-2xl border border-orange-500/30 bg-orange-500/10 px-3 py-2 text-sm text-orange-700 dark:text-orange-300">
                      This project is archived. Restore it before editing details or adding members.
                    </div>
                  ) : null}

                  <Tabs defaultValue="overview" className="w-full">
                    <TabsList className="grid h-9 w-full grid-cols-3">
                      <TabsTrigger value="overview">Overview</TabsTrigger>
                      <TabsTrigger value="access">Access</TabsTrigger>
                      <TabsTrigger value="timeline">Timeline</TabsTrigger>
                    </TabsList>

                    <TabsContent value="overview" className="mt-4 space-y-4">
                      <Card>
                        <CardHeader>
                          <CardTitle>Project brief</CardTitle>
                          <CardDescription>Scope and current project state.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-4">
                          <div>
                            <p className="mb-1 text-xs font-medium text-muted-foreground">Description</p>
                            <p className="text-sm leading-6">
                              {detail.description || (
                                <span className="text-muted-foreground">No description provided.</span>
                              )}
                            </p>
                          </div>
                          <Separator />
                          <div className="grid gap-3 sm:grid-cols-2">
                            <SheetDetailField label="Members" value={String(detail.memberCount)} icon={<Users className="size-3.5" />} />
                            <SheetDetailField label="Priority" value={detail.priority.toLowerCase()} />
                            <SheetDetailField label="Created" value={new Date(detail.createdAt).toLocaleDateString()} icon={<CalendarDays className="size-3.5" />} />
                            <SheetDetailField label="Updated" value={new Date(detail.updatedAt).toLocaleDateString()} icon={<Clock className="size-3.5" />} />
                          </div>
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="access" className="mt-4 space-y-4">
                      <Card>
                        <CardHeader>
                          <CardTitle>Access</CardTitle>
                          <CardDescription>Ownership, visibility, and your current role.</CardDescription>
                        </CardHeader>
                        <CardContent className="grid gap-3 sm:grid-cols-2">
                          <SheetDetailField label="Owner" value={detail.ownerId} mono icon={<User className="size-3.5" />} />
                          <SheetDetailField label="Created by" value={detail.createdBy} mono />
                          <SheetDetailField label="Visibility" value={detail.visibility.toLowerCase()} />
                          <SheetDetailField label="Your role" value={detail.projectRole?.toLowerCase() ?? (isAdmin ? "admin" : "—")} />
                        </CardContent>
                      </Card>
                    </TabsContent>

                    <TabsContent value="timeline" className="mt-4 space-y-4">
                      <Card>
                        <CardHeader>
                          <CardTitle>Lifecycle</CardTitle>
                          <CardDescription>Important project timestamps.</CardDescription>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <SheetDetailField label="Created" value={new Date(detail.createdAt).toLocaleString()} />
                          <SheetDetailField label="Updated" value={new Date(detail.updatedAt).toLocaleString()} />
                          <SheetDetailField label="Archived at" value={detail.archivedAt ? new Date(detail.archivedAt).toLocaleString() : "Not archived"} />
                          <SheetDetailField label="Restored at" value={detail.restoredAt ? new Date(detail.restoredAt).toLocaleString() : "Not restored"} />
                        </CardContent>
                      </Card>
                    </TabsContent>
                  </Tabs>
                </div>
              </div>

              <SheetFooter className="border-t bg-background p-4">
                <div className="flex w-full flex-col gap-2 sm:flex-row">
                  <Button asChild className="flex-1">
                    <Link href={`/projects/${detail.id}`}>
                      <ExternalLink className="size-4" />
                      Open workspace
                    </Link>
                  </Button>
                  {isAdmin ? (
                    <>
                      <Button
                        variant="outline"
                        className="flex-1"
                        disabled={detail.status === "ARCHIVED" || busyId === detail.id}
                        onClick={() => openEditFromDetail(detail)}
                      >
                        <Edit className="size-4" />
                        Edit
                      </Button>
                      {detail.status === "ARCHIVED" ? (
                        <Button
                          variant="outline"
                          className="flex-1"
                          disabled={busyId === detail.id}
                          onClick={() => setRestoreTarget(projectListItemFromDetail(detail))}
                        >
                          <ArchiveRestore className="size-4" />
                          Restore
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          className="flex-1"
                          disabled={busyId === detail.id}
                          onClick={() => setArchiveTarget(projectListItemFromDetail(detail))}
                        >
                          <Archive className="size-4" />
                          Archive
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        className="flex-1 text-destructive"
                        disabled={busyId === detail.id}
                        onClick={() => setDeleteTarget(projectListItemFromDetail(detail))}
                      >
                        <Trash2 className="size-4" />
                        Delete
                      </Button>
                    </>
                  ) : null}
                </div>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      <ProjectFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        initial={editInitial}
        onSaved={() => void load()}
      />

      <ConfirmDialog
        open={!!archiveTarget}
        onOpenChange={(o) => !o && setArchiveTarget(null)}
        title={`Archive "${archiveTarget?.name}"?`}
        description="Archived projects become read-only. Members are notified. You can restore it later."
        confirmLabel="Archive"
        onConfirm={confirmArchive}
      />
      <ConfirmDialog
        open={!!restoreTarget}
        onOpenChange={(o) => !o && setRestoreTarget(null)}
        title={`Restore "${restoreTarget?.name}"?`}
        description="The project becomes active again and members are notified."
        confirmLabel="Restore"
        onConfirm={confirmRestore}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title={`Delete "${deleteTarget?.name}"?`}
        description="This soft-deletes the project and removes it from all lists. This cannot be undone from the UI."
        confirmLabel="Delete project"
        destructive
        onConfirm={confirmDelete}
      />
      <ConfirmDialog
        open={!!bulkConfirm}
        onOpenChange={(o) => !o && setBulkConfirm(null)}
        title={
          bulkConfirm?.type === "archive"
            ? "Archive selected projects?"
            : "Delete selected projects?"
        }
        description={
          bulkConfirm?.type === "archive"
            ? `This makes ${bulkConfirm.projects.length} selected project(s) read-only and notifies members.`
            : `This soft-deletes ${bulkConfirm?.projects.length ?? 0} selected project(s) and removes them from project lists.`
        }
        confirmLabel={
          bulkBusy
            ? "Working..."
            : bulkConfirm?.type === "archive"
              ? "Archive projects"
              : "Delete projects"
        }
        destructive={bulkConfirm?.type === "delete"}
        onConfirm={() => void confirmBulkAction()}
      />
    </div>
  );
}

function SheetDetailField({
  label,
  value,
  icon,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  icon?: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="rounded-2xl border bg-muted/25 px-3 py-2">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        {label}
      </p>
      <div className={cn("mt-1 truncate text-sm font-medium capitalize", mono && "font-mono text-xs normal-case")}>
        {value}
      </div>
    </div>
  );
}

function ProjectCardsView({
  projects,
  loading,
  isAdmin,
  busyId,
  memberPreviews,
  onOpenDetail,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
}: {
  projects: ProjectListItem[];
  loading: boolean;
  isAdmin: boolean;
  busyId: string | null;
  memberPreviews: Record<string, ProjectMemberPreview>;
  onOpenDetail: (id: string) => void | Promise<void>;
  onEdit: (project: ProjectListItem) => void | Promise<void>;
  onArchive: (project: ProjectListItem) => void;
  onRestore: (project: ProjectListItem) => void;
  onDelete: (project: ProjectListItem) => void;
}) {
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(9);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Card key={index} className="animate-fade-in-up">
            <CardHeader>
              <Skeleton className="h-10 w-10 rounded-2xl" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-28" />
            </CardHeader>
            <CardContent className="space-y-4">
              <Skeleton className="h-6 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-9 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (projects.length === 0) {
    return <EmptyState type="projects" />;
  }

  const pageCount = Math.max(1, Math.ceil(projects.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pagedProjects = projects.slice(
    safePage * pageSize,
    (safePage + 1) * pageSize,
  );

  return (
    <div className="space-y-4">
      <div className="stagger-pop grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {pagedProjects.map((project) => {
        const preview = memberPreviews[project.id];
        const members = preview?.members ?? [];
        const memberCount = preview?.count ?? null;
        const archived = project.status === "ARCHIVED";

        return (
          <Card
            key={project.id}
            role="button"
            tabIndex={0}
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("[data-no-row-click]")) return;
              void onOpenDetail(project.id);
            }}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                void onOpenDetail(project.id);
              }
            }}
            className="group/card h-full cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-foreground/5 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
          >
            <CardHeader className="gap-4">
              <div className="flex items-start justify-between gap-3">
                <span
                  className={cn(
                    "flex size-11 shrink-0 items-center justify-center rounded-2xl shadow-sm",
                    archived
                      ? "bg-muted text-muted-foreground"
                      : "bg-primary text-primary-foreground",
                  )}
                >
                  <FolderKanban className="size-5" />
                </span>
                {isAdmin ? (
                  <div
                    data-no-row-click
                    onClick={(event) => event.stopPropagation()}
                    onPointerDown={(event) => event.stopPropagation()}
                  >
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={busyId === project.id}
                          aria-label={`Actions for ${project.name}`}
                        >
                          {busyId === project.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <MoreHorizontal className="size-4" />
                          )}
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link href={`/projects/${project.id}`} className="flex items-center gap-2">
                            <ExternalLink className="size-4" /> Open workspace
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onSelect={() => void onOpenDetail(project.id)}>
                          <Eye className="size-4" /> View details
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          disabled={archived}
                          onSelect={() => void onEdit(project)}
                        >
                          <Edit className="size-4" /> Edit
                        </DropdownMenuItem>
                        {archived ? (
                          <DropdownMenuItem onSelect={() => onRestore(project)}>
                            <ArchiveRestore className="size-4" /> Restore
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onSelect={() => onArchive(project)}>
                            <Archive className="size-4" /> Archive
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-destructive focus:text-destructive"
                          onSelect={() => onDelete(project)}
                        >
                          <Trash2 className="size-4" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                ) : null}
              </div>

              <div className="min-w-0">
                <CardTitle className="truncate text-base">
                  <Link
                    href={`/projects/${project.id}`}
                    data-no-row-click
                    className="hover:underline"
                  >
                    {project.name}
                  </Link>
                </CardTitle>
                <CardDescription className="mt-1 truncate font-mono text-xs">
                  {project.slug}
                </CardDescription>
              </div>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Badge
                  variant="outline"
                  className={cn("text-xs capitalize", PROJECT_STATUS_BADGE[project.status])}
                >
                  {project.status.toLowerCase()}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn("text-xs capitalize", PROJECT_PRIORITY_BADGE[project.priority])}
                >
                  {project.priority.toLowerCase()}
                </Badge>
                <Badge
                  variant="outline"
                  className={cn("text-xs capitalize", PROJECT_VISIBILITY_BADGE[project.visibility])}
                >
                  {project.visibility.toLowerCase()}
                </Badge>
              </div>

              <div className="rounded-2xl border bg-muted/25 p-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Users className="size-4" />
                    <span>{memberCount ?? "—"} member(s)</span>
                  </div>
                  {project.projectRole ? (
                    <Badge
                      variant="outline"
                      className={cn("shrink-0 text-xs capitalize", PROJECT_ROLE_BADGE[project.projectRole])}
                    >
                      {project.projectRole.toLowerCase()}
                    </Badge>
                  ) : null}
                </div>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <div className="flex -space-x-2">
                    {members.slice(0, 4).map((member) => (
                      <Avatar key={member.id} className="size-7 border-2 border-background">
                        <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">
                          {initials(member.user.displayName)}
                        </AvatarFallback>
                      </Avatar>
                    ))}
                    {members.length === 0 ? (
                      <span className="text-xs text-muted-foreground">No active preview</span>
                    ) : null}
                  </div>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="size-3.5" />
                    {new Date(project.updatedAt).toLocaleDateString()}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2" data-no-row-click>
                <Button asChild size="sm" className="flex-1">
                  <Link href={`/projects/${project.id}`}>
                    <ExternalLink className="size-4" />
                    Open
                  </Link>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="flex-1"
                  onClick={() => void onOpenDetail(project.id)}
                >
                  <Eye className="size-4" />
                  Details
                </Button>
              </div>
            </CardContent>
          </Card>
        );
      })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card px-3 py-2">
        <div className="text-sm text-muted-foreground">
          {projects.length} card(s)
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 text-sm text-muted-foreground">
            <span>Rows:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setPage(0);
              }}
            >
              <SelectTrigger className="h-8 w-16">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[6, 9, 12, 24].map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <span className="text-sm text-muted-foreground">
            Page {safePage + 1} of {pageCount}
          </span>
          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(0)}
              disabled={safePage === 0}
              aria-label="First cards page"
            >
              <ChevronsLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.max(0, safePage - 1))}
              disabled={safePage === 0}
              aria-label="Previous cards page"
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
              disabled={safePage >= pageCount - 1}
              aria-label="Next cards page"
            >
              <ChevronRight className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              onClick={() => setPage(pageCount - 1)}
              disabled={safePage >= pageCount - 1}
              aria-label="Last cards page"
            >
              <ChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

function projectListItemFromDetail(project: ProjectDetail): ProjectListItem {
  return {
    id: project.id,
    name: project.name,
    slug: project.slug,
    status: project.status,
    visibility: project.visibility,
    priority: project.priority,
    isMember: project.isMember,
    projectRole: project.projectRole,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}

function initials(value: string): string {
  const words = value.trim().split(/[\s._+-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0] ?? ""}${words[1][0] ?? ""}`.toUpperCase();
  }
  return (words[0] ?? value).slice(0, 2).toUpperCase();
}
