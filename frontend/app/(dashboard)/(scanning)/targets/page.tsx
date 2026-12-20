"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  Archive,
  ArchiveRestore,
  Cpu,
  Eye,
  Globe,
  HeartPulse,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Server,
  Shield,
  ShieldCheck,
  Target as TargetIcon,
  Trash2,
} from "lucide-react";
import { projectsApi, targetsApi, zapApi } from "@/lib/sample-data";
import type {
  Target,
  TargetHealthStatus,
  ZapHealth,
} from "@/lib/scanning/types";
import { cn } from "@/lib/utils";
import type { Column } from "@/components/data-table/data-table";
import { LocalDataTable } from "@/components/data-table/local-data-table";
import { SCANNING_EMPTY_STATES } from "@/components/scanning/empty-states";
import {
  PendingAction,
  PendingMenuItem,
} from "@/components/scanning/pending-action";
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

function zapDescription(zap: ZapHealth | undefined) {
  if (!zap) return "ZAP API is not reachable from the backend.";
  if (zap.status === "UP") {
    return `ZAP API reachable at ${zap.zapBaseUrl}${zap.latencyMs ? ` (${zap.latencyMs}ms)` : ""}.`;
  }
  const reason = zap.errorMessage ?? "The ZAP API check failed.";
  const code = zap.errorCode ? ` (${zap.errorCode})` : "";
  return `ZAP daemon UI may be reachable, but its API check failed at ${zap.zapBaseUrl}: ${reason}${code}`;
}

const NO_TARGETS: Target[] = [];

export default function TargetsPage() {
  const router = useRouter();
  const [chosenProjectId, setProjectId] = React.useState<string>();
  const [createOpen, setCreateOpen] = React.useState(false);

  const { data: projects } = useQuery({
    queryKey: ["scanning", "projects"],
    queryFn: projectsApi.list,
  });
  const projectId = chosenProjectId ?? projects?.data[0]?.id ?? "";

  const { data: targetsReply, isPending: loading } = useQuery({
    queryKey: ["scanning", "targets", projectId],
    queryFn: () => targetsApi.list(projectId),
    enabled: projectId !== "",
  });
  const targets = targetsReply?.data ?? NO_TARGETS;

  const { data: zapReply, refetch: refreshZap } = useQuery({
    queryKey: ["scanning", "zap-health"],
    queryFn: zapApi.health,
  });
  const zap = zapReply?.data;

  const stats = React.useMemo(() => {
    const total = targets.length;
    const active = targets.filter((t) => t.status === "ACTIVE").length;
    const archived = targets.filter((t) => t.status === "ARCHIVED").length;
    const healthy = targets.filter((t) => t.lastHealthStatus === "UP").length;
    return { total, active, archived, healthy };
  }, [targets]);

  const columns: Column<Target>[] = [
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
          <div className="text-right">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Actions for ${t.name}`}
                >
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
                <PendingMenuItem>
                  <RefreshCw className="size-4" />
                  Health check
                </PendingMenuItem>
                <DropdownMenuSeparator />
                {t.status === "ARCHIVED" ? (
                  <PendingMenuItem>
                    <ArchiveRestore className="size-4" />
                    Restore
                  </PendingMenuItem>
                ) : (
                  <PendingMenuItem>
                    <Archive className="size-4" />
                    Archive
                  </PendingMenuItem>
                )}
                <PendingMenuItem variant="destructive">
                  <Trash2 className="size-4" />
                  Delete
                </PendingMenuItem>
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
            <SelectTrigger aria-label="Project" className="w-[220px]">
              <SelectValue placeholder="Select a project" />
            </SelectTrigger>
            <SelectContent>
              {projects?.data.map((p) => (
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
            aria-label="Check ZAP again"
            onClick={() => void refreshZap()}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </AlertTitle>
        <AlertDescription>
          {zapDescription(zap)}
        </AlertDescription>
      </Alert>

      <LocalDataTable
        label="Targets"
        columns={columns}
        data={targets}
        getRowId={(target) => target.id}
        loading={loading}
        searchKey="name"
        searchLabel="Search targets by name"
        empty={SCANNING_EMPTY_STATES.targets}
        onRowClick={(t) => router.push(`/targets/${t.id}`)}
      />

      <CreateTargetDialog
        key={createOpen ? "open" : "closed"}
        open={createOpen}
        onOpenChange={setCreateOpen}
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

function CreateTargetDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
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

  function onUrlBlur() {
    if (publicBaseUrl && !host) {
      const d = deriveHost(publicBaseUrl);
      setScheme(d.scheme);
      setHost(d.host);
      setPort(d.port);
    }
  }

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
                <SelectTrigger aria-label="Type">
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
                <SelectTrigger aria-label="Environment">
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
                <SelectTrigger aria-label="Scheme">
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
            <Label htmlFor="target-description">Description (optional)</Label>
            <Textarea
              id="target-description"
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
          <PendingAction>Create target</PendingAction>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
