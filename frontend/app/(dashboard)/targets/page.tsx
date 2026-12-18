"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  Archive,
  ArchiveRestore,
  Cpu,
  Eye,
  Globe,
  HeartPulse,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Server,
  Shield,
  ShieldCheck,
  Target as TargetIcon,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-context";
import { projectsApi, targetsApi, zapApi } from "@/lib/api/endpoints";
import type {
  ProjectListItem,
  Target,
  TargetHealthStatus,
  ZapHealth,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";

const TYPE_ICONS: Record<string, React.ReactNode> = {
  WEB_APP: <Globe className="size-3.5" />,
  API: <Server className="size-3.5" />,
  MICROSERVICE: <Cpu className="size-3.5" />,
};

const HEALTH_DOT: Record<TargetHealthStatus, string> = {
  UP: "bg-green-500",
  DOWN: "bg-red-500",
  UNKNOWN: "bg-muted-foreground",
};

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "bg-green-500/10 text-green-600 border-green-500/30",
  INACTIVE: "bg-yellow-500/10 text-yellow-600 border-yellow-500/30",
  ARCHIVED: "bg-muted text-muted-foreground",
};

const ZAP_BADGE: Record<string, string> = {
  UP: "bg-green-500/10 text-green-600 border-green-500/30",
  DEGRADED: "bg-yellow-500/10 text-yellow-600 border-yellow-500/30",
  DOWN: "bg-red-500/10 text-red-600 border-red-500/30",
};

function errMessage(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.message : fallback;
}

function zapDescription(zap: ZapHealth | null, error: string | null) {
  if (!zap) return error ?? "ZAP API is not reachable from the backend.";
  if (zap.status === "UP") {
    return `ZAP API reachable at ${zap.zapBaseUrl}${zap.latencyMs ? ` (${zap.latencyMs}ms)` : ""}.`;
  }
  const reason = zap.errorMessage ?? "The ZAP API check failed.";
  const code = zap.errorCode ? ` (${zap.errorCode})` : "";
  return `ZAP daemon UI may be reachable, but its API check failed at ${zap.zapBaseUrl}: ${reason}${code}`;
}

export default function TargetsPage() {
  const router = useRouter();
  const { isAdmin } = useAuth();
  const [projects, setProjects] = React.useState<ProjectListItem[]>([]);
  const [projectId, setProjectId] = React.useState<string>("");
  const [targets, setTargets] = React.useState<Target[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [confirm, setConfirm] = React.useState<{
    target: Target;
    action: "archive" | "restore" | "delete";
  } | null>(null);
  const [zap, setZap] = React.useState<ZapHealth | null>(null);
  const [zapError, setZapError] = React.useState<string | null>(null);

  // Load projects and default to one the caller can actually open.
  //
  // The list is a DISCOVERY surface: it returns INTERNAL projects with
  // `isMember: false` so a non-member can find them and request access. Every
  // project-scoped route, however, is membership-gated. Defaulting to
  // `data[0]` therefore selected a project the caller could see but not read,
  // and the very next request answered 403 — surfacing "You do not have access
  // to this project." on a page the user had merely opened.
  //
  // An ADMIN also reports `isMember: false` yet passes the membership check by
  // role, so the rule is "a member project, or anything at all when admin",
  // not "a member project" alone.
  React.useEffect(() => {
    projectsApi
      .list({ limit: 100, sortBy: "name", sortOrder: "asc" })
      .then((res) => {
        setProjects(res.data);
        if (projectId) return;
        const openable =
          res.data.find((project) => project.isMember) ??
          (isAdmin ? res.data[0] : undefined);
        if (openable) setProjectId(openable.id);
      })
      .catch((e) => toast.error(errMessage(e, "Failed to load projects.")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  /** Projects this caller may actually open, for the picker and empty state. */
  const openableProjects = React.useMemo(
    () => (isAdmin ? projects : projects.filter((project) => project.isMember)),
    [projects, isAdmin],
  );

  const loadTargets = React.useCallback(async (pid: string) => {
    if (!pid) return;
    setLoading(true);
    try {
      const res = await targetsApi.list(pid, { limit: 100 });
      setTargets(res.data);
    } catch (e) {
      toast.error(errMessage(e, "Failed to load targets."));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (projectId) void loadTargets(projectId);
  }, [projectId, loadTargets]);

  const refreshZap = React.useCallback(async () => {
    setZapError(null);
    try {
      const { data } = await zapApi.health();
      setZap(data);
    } catch (e) {
      setZap(null);
      setZapError(errMessage(e, "ZAP is unreachable."));
    }
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshZap();
  }, [refreshZap]);

  async function runHealthCheck(target: Target) {
    const toastId = toast.loading(`Checking ${target.name}...`);
    try {
      const { data } = await targetsApi.healthCheck(target.id);
      toast.success(
        `${target.name} is ${data.status}${data.httpStatus ? ` (HTTP ${data.httpStatus}, ${data.latencyMs}ms)` : ""}.`,
        { id: toastId },
      );
      void loadTargets(projectId);
    } catch (e) {
      const msg =
        e instanceof ApiError && e.code === "CHECK_TIMEOUT"
          ? "Health check timed out."
          : errMessage(e, "Health check failed.");
      toast.error(msg, { id: toastId });
      void loadTargets(projectId);
    }
  }

  async function runConfirmedAction() {
    if (!confirm) return;
    const { target, action } = confirm;
    try {
      if (action === "archive") await targetsApi.archive(target.id);
      if (action === "restore") await targetsApi.restore(target.id);
      if (action === "delete") await targetsApi.remove(target.id);
      toast.success(`Target ${action}d.`);
      void loadTargets(projectId);
    } catch (e) {
      toast.error(errMessage(e, `Failed to ${action} target.`));
    } finally {
      setConfirm(null);
    }
  }

  const stats = React.useMemo(() => {
    const total = targets.length;
    const active = targets.filter((t) => t.status === "ACTIVE").length;
    const archived = targets.filter((t) => t.status === "ARCHIVED").length;
    const healthy = targets.filter((t) => t.lastHealthStatus === "UP").length;
    return { total, active, archived, healthy };
  }, [targets]);

  const columns: ColumnDef<Target>[] = [
    {
      accessorKey: "name",
      header: "Name",
      cell: ({ row }) => (
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={cn(
              "size-1.5 rounded-full shrink-0",
              HEALTH_DOT[row.original.lastHealthStatus],
            )}
          />
          <div className="min-w-0">
            <div className="font-medium truncate">{row.original.name}</div>
            <div className="text-xs font-mono text-muted-foreground truncate max-w-[280px]">
              {row.original.publicBaseUrl}
            </div>
          </div>
        </div>
      ),
    },
    {
      accessorKey: "type",
      header: "Type",
      cell: ({ row }) => (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground uppercase font-medium">
          {TYPE_ICONS[row.original.type] ?? <Shield className="size-3.5" />}
          {row.original.type.replace("_", " ")}
        </div>
      ),
    },
    {
      accessorKey: "environment",
      header: "Env",
      cell: ({ row }) => (
        <Badge variant="outline" className="text-xs capitalize">
          {row.original.environment.toLowerCase()}
        </Badge>
      ),
    },
    {
      accessorKey: "lastHealthStatus",
      header: "Health",
      cell: ({ row }) => (
        <span className="text-xs font-medium">
          {row.original.lastHealthStatus}
        </span>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={cn("text-xs", STATUS_BADGE[row.original.status])}
        >
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: "actions",
      cell: ({ row }) => {
        const t = row.original;
        return (
          <div data-no-row-click className="text-right">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm">
                  <MoreHorizontal className="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onClick={() => router.push(`/targets/${t.id}`)}
                >
                  <Eye className="size-4" />
                  View & scopes
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => runHealthCheck(t)}>
                  <RefreshCw className="size-4" />
                  Health check
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {t.status === "ARCHIVED" ? (
                  <DropdownMenuItem
                    onClick={() => setConfirm({ target: t, action: "restore" })}
                  >
                    <ArchiveRestore className="size-4" />
                    Restore
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onClick={() => setConfirm({ target: t, action: "archive" })}
                  >
                    <Archive className="size-4" />
                    Archive
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => setConfirm({ target: t, action: "delete" })}
                >
                  <Trash2 className="size-4" />
                  Delete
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
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Targets</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Authorized systems to test, their allowed hosts, and scan scopes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={projectId} onValueChange={setProjectId}>
            <SelectTrigger className="w-[220px]">
              <SelectValue placeholder="Select a project" />
            </SelectTrigger>
            <SelectContent>
              {openableProjects.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            disabled={!projectId}
            onClick={() => setCreateOpen(true)}
          >
            <Plus className="size-4" />
            Add Target
          </Button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <StatCard
          title="Total"
          value={stats.total}
          description="Registered targets"
          icon={<TargetIcon className="size-4" />}
        />
        <StatCard
          title="Active"
          value={stats.active}
          description="Ready for testing"
          icon={<ShieldCheck className="size-4" />}
        />
        <StatCard
          title="Healthy"
          value={stats.healthy}
          description={
            stats.total ? `Reachable of ${stats.total}` : "Reachable targets"
          }
          icon={<HeartPulse className="size-4" />}
        />
        <StatCard
          title="Archived"
          value={stats.archived}
          description="Stored read-only"
          icon={<Archive className="size-4" />}
        />
      </div>

      <Alert
        className={
          zap?.status === "UP" ? "" : "border-red-500/40 bg-red-500/5"
        }
      >
        <Activity className="size-4" />
        <AlertTitle className="flex items-center gap-2">
          OWASP ZAP integration
          <Badge
            variant="outline"
            className={cn("text-xs", ZAP_BADGE[zap?.status ?? "DOWN"])}
          >
            {zap?.status ?? "DOWN"}
          </Badge>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => void refreshZap()}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </AlertTitle>
        <AlertDescription>
          {zapDescription(zap, zapError)}
        </AlertDescription>
      </Alert>

      {openableProjects.length === 0 ? (
        <div className="text-sm text-muted-foreground">
          {projects.length === 0
            ? "You have no projects yet. Create a project first to add targets."
            : "You are not a member of any project yet. Ask a project owner to add you before managing its targets."}
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={targets}
          loading={loading}
          searchKey="name"
          searchPlaceholder="Search targets by name..."
          emptyType="targets"
          onRowClick={(t) => router.push(`/targets/${t.id}`)}
        />
      )}

      <CreateTargetDialog
        key={createOpen ? "open" : "closed"}
        open={createOpen}
        onOpenChange={setCreateOpen}
        projectId={projectId}
        onCreated={() => {
          setCreateOpen(false);
          void loadTargets(projectId);
        }}
      />

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm?.action === "delete"
            ? "Delete target?"
            : confirm?.action === "archive"
              ? "Archive target?"
              : "Restore target?"
        }
        description={
          confirm?.action === "delete"
            ? `"${confirm.target.name}" will be soft-deleted along with its allowed hosts.`
            : confirm?.action === "archive"
              ? `"${confirm?.target.name}" will become read-only until restored.`
              : `"${confirm?.target.name}" will become active again.`
        }
        confirmLabel={
          confirm?.action === "delete"
            ? "Delete"
            : confirm?.action === "archive"
              ? "Archive"
              : "Restore"
        }
        destructive={confirm?.action === "delete"}
        onConfirm={runConfirmedAction}
      />
    </div>
  );
}

// ─── Create target dialog ─────────────────────────────────────────────────────

function StatCard({
  title,
  value,
  description,
  icon,
}: {
  title: string;
  value: number;
  description: string;
  icon: React.ReactNode;
}) {
  return (
    <Card>
      <CardContent className="flex items-center justify-between gap-4 p-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{title}</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            {value}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>
        <span className="flex size-10 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {icon}
        </span>
      </CardContent>
    </Card>
  );
}

function deriveHost(url: string): {
  scheme: "http" | "https";
  host: string;
  port: string;
} {
  try {
    const u = new URL(url);
    return {
      scheme: u.protocol === "https:" ? "https" : "http",
      host: u.hostname,
      port: u.port,
    };
  } catch {
    return { scheme: "http", host: "", port: "" };
  }
}

function sameHostBoundary(
  left: { scheme: "http" | "https"; host: string; port: string },
  right: { scheme: "http" | "https"; host: string; port: string },
) {
  const port = (value: typeof left) =>
    value.port || (value.scheme === "https" ? "443" : "80");
  return (
    left.scheme === right.scheme &&
    left.host.toLowerCase() === right.host.toLowerCase() &&
    port(left) === port(right)
  );
}

function CreateTargetDialog({
  open,
  onOpenChange,
  projectId,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  projectId: string;
  onCreated: () => void;
}) {
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [type, setType] = React.useState("WEB_APP");
  const [environment, setEnvironment] = React.useState("LOCAL");
  const [publicBaseUrl, setPublicBaseUrl] = React.useState("");
  const [zapTargetUrl, setZapTargetUrl] = React.useState("");
  const [scheme, setScheme] = React.useState<"http" | "https">("http");
  const [host, setHost] = React.useState("");
  const [port, setPort] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  function onUrlBlur() {
    if (publicBaseUrl && !host) {
      const d = deriveHost(publicBaseUrl);
      setScheme(d.scheme);
      setHost(d.host);
      setPort(d.port);
    }
  }

  async function submit() {
    setSubmitting(true);
    try {
      const primaryHost = {
        scheme,
        host: host.trim(),
        port: port ? Number(port) : undefined,
        isPrimary: true,
      };
      const publicBoundary = {
        scheme,
        host: host.trim(),
        port,
      };
      const zapBoundary = zapTargetUrl.trim()
        ? deriveHost(zapTargetUrl.trim())
        : null;
      const allowedHosts = [
        primaryHost,
        ...(zapBoundary?.host && !sameHostBoundary(publicBoundary, zapBoundary)
          ? [
              {
                scheme: zapBoundary.scheme,
                host: zapBoundary.host,
                port: zapBoundary.port ? Number(zapBoundary.port) : undefined,
                isPrimary: false,
              },
            ]
          : []),
      ];
      await targetsApi.create(projectId, {
        name: name.trim(),
        description: description.trim() || undefined,
        type: type as never,
        environment: environment as never,
        publicBaseUrl: publicBaseUrl.trim(),
        zapTargetUrl: zapTargetUrl.trim() || undefined,
        allowedHosts,
      });
      toast.success("Target created.");
      onCreated();
    } catch (e) {
      if (e instanceof ApiError && e.details?.length) {
        toast.error(e.details.map((d) => d.message).join(" "));
      } else {
        toast.error(errMessage(e, "Failed to create target."));
      }
    } finally {
      setSubmitting(false);
    }
  }

  const canSubmit =
    name.trim().length >= 2 && publicBaseUrl.trim() && host.trim();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add target</DialogTitle>
          <DialogDescription>
            Register an authorized system to test inside this project.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="OWASP Juice Shop"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[
                    "WEB_APP",
                    "API",
                    "MOBILE_BACKEND",
                    "MICROSERVICE",
                    "OTHER",
                  ].map((t) => (
                    <SelectItem key={t} value={t}>
                      {t.replace("_", " ")}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Environment</Label>
              <Select value={environment} onValueChange={setEnvironment}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["LOCAL", "DEV", "STAGING", "PROD"].map((v) => (
                    <SelectItem key={v} value={v}>
                      {v}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Public base URL (browser-facing)</Label>
            <Input
              value={publicBaseUrl}
              onChange={(e) => setPublicBaseUrl(e.target.value)}
              onBlur={onUrlBlur}
              placeholder="http://192.168.1.10:3000"
            />
            <p className="text-xs text-muted-foreground">
              Must be reachable directly from the browser and NestJS backend.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>ZAP target URL (optional)</Label>
            <Input
              value={zapTargetUrl}
              onChange={(e) => setZapTargetUrl(e.target.value)}
              placeholder="http://juice-shop:3000"
            />
            <p className="text-xs text-muted-foreground">
              Use the Docker/VM hostname visible from ZAP. Its host boundary is
              added automatically when it differs from the public URL.
            </p>
          </div>
          <div className="rounded-md border p-3 space-y-2">
            <Label className="text-xs text-muted-foreground">
              Primary allowed host
            </Label>
            <div className="grid grid-cols-[90px_1fr_90px] gap-2">
              <Select
                value={scheme}
                onValueChange={(v) => setScheme(v as "http" | "https")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="http">http</SelectItem>
                  <SelectItem value="https">https</SelectItem>
                </SelectContent>
              </Select>
              <Input
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="juice-shop"
              />
              <Input
                value={port}
                onChange={(e) => setPort(e.target.value)}
                placeholder="port"
                inputMode="numeric"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Description (optional)</Label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={!canSubmit || submitting} onClick={submit}>
            {submitting && <Loader2 className="size-4 animate-spin" />}
            Create target
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
