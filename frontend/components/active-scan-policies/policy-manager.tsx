"use client";

import * as React from "react";
import type { ColumnDef } from "@/components/data-table/data-table";
import { DataTable } from "@/components/data-table/data-table";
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
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ApiError } from "@/lib/api/client";
import {
  activeScanGuardrailsApi,
  activeScanPoliciesApi,
} from "@/lib/api/endpoints";
import type {
  ActiveScanGuardrail,
  ActiveScanPolicy,
  ActiveScanPolicyDetail,
  ActiveScanPolicySource,
  ActiveScanPolicyStatus,
  UpdateActiveScanPolicyDraftRequest,
} from "@/lib/api/types";
import { useAuth } from "@/lib/auth/auth-context";
import { cn } from "@/lib/utils";
import {
  Boxes,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock3,
  Copy,
  DatabaseZap,
  Eye,
  FileLock2,
  GitBranch,
  Loader2,
  LayoutGrid,
  MoreHorizontal,
  RefreshCw,
  Search,
  ShieldCheck,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import { ClonePolicyDialog } from "./clone-policy-dialog";
import { PolicyDetailSheet } from "./policy-detail-sheet";

const SOURCE_CLASS = {
  OFFICIAL:
    "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  CUSTOM:
    "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
  ZAP_EXTERNAL:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
} as const;

const STATUS_CLASS = {
  ACTIVE:
    "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
  ARCHIVED: "border-muted-foreground/20 bg-muted text-muted-foreground",
} as const;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

type PolicyViewMode = "cards" | "table";

export function PolicyManager() {
  const { isAdmin } = useAuth();
  const [policies, setPolicies] = React.useState<ActiveScanPolicy[]>([]);
  const [guardrails, setGuardrails] = React.useState<ActiveScanGuardrail[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<ActiveScanPolicyDetail | null>(
    null,
  );
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [cloneSource, setCloneSource] = React.useState<ActiveScanPolicy | null>(
    null,
  );
  const [search, setSearch] = React.useState("");
  const [source, setSource] = React.useState<ActiveScanPolicySource | "ALL">(
    "ALL",
  );
  const [status, setStatus] = React.useState<ActiveScanPolicyStatus | "ALL">(
    "ACTIVE",
  );
  const [viewMode, setViewMode] = React.useState<PolicyViewMode>("cards");

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [{ data: policyData }, { data: guardrailData }] = await Promise.all(
        [
          activeScanPoliciesApi.list(),
          activeScanGuardrailsApi.list({ status: "ACTIVE" }),
        ],
      );
      setPolicies(policyData);
      setGuardrails(guardrailData);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load Active Scan policies."));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // Async API hydration after the authenticated dashboard mounts.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const filtered = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    return policies.filter((policy) => {
      if (source !== "ALL" && policy.source !== source) return false;
      if (status !== "ALL" && policy.status !== status) return false;
      if (!query) return true;
      return [
        policy.displayName,
        policy.description ?? "",
        policy.zapPolicyName ?? "",
      ].some((value) => value.toLowerCase().includes(query));
    });
  }, [policies, search, source, status]);
  const policyStats = React.useMemo(
    () => ({
      active: policies.filter((policy) => policy.status === "ACTIVE").length,
      launchable: policies.filter(
        (policy) =>
          policy.status === "ACTIVE" &&
          policy.publishedVersion != null &&
          policy.publishedVersion.runnableRuleCount > 0,
      ).length,
      draftOnly: policies.filter(
        (policy) =>
          policy.status === "ACTIVE" &&
          policy.draftVersion != null &&
          policy.publishedVersion == null,
      ).length,
      archived: policies.filter((policy) => policy.status === "ARCHIVED")
        .length,
    }),
    [policies],
  );

  async function openDetail(policyId: string) {
    setSelectedId(policyId);
    setDetail(null);
    setDetailLoading(true);
    try {
      const { data } = await activeScanPoliciesApi.detail(policyId);
      setDetail(data);
    } catch (error) {
      toast.error(errorMessage(error, "Could not load policy details."));
    } finally {
      setDetailLoading(false);
    }
  }

  async function refreshDetail() {
    if (!selectedId) return;
    const { data } = await activeScanPoliciesApi.detail(selectedId);
    setDetail(data);
  }

  async function syncCatalog() {
    setBusy(true);
    try {
      const { data } = await activeScanPoliciesApi.sync();
      toast.success(
        `ZAP ${data.zapVersion}: ${data.policyCount} policies, ${data.createdVersions} new version(s).`,
      );
      await load();
    } catch (error) {
      toast.error(
        errorMessage(error, "Could not synchronize the ZAP catalogue."),
      );
    } finally {
      setBusy(false);
    }
  }

  async function clonePolicy(body: {
    displayName: string;
    description?: string;
  }) {
    if (!cloneSource) return;
    setBusy(true);
    try {
      const { data } = await activeScanPoliciesApi.clone(cloneSource.id, body);
      const draft = data.draftVersion;
      toast.success(
        `${data.displayName} ${draft ? `v${draft.version}` : ""} draft created. Opened in Versions & rules.`,
      );
      setCloneSource(null);
      // A clone is a new CUSTOM policy family, not a version nested below the
      // read-only source. Reset potentially excluding filters before opening it.
      setSource("CUSTOM");
      setStatus("ACTIVE");
      setSearch("");
      setViewMode("cards");
      setSelectedId(data.id);
      setDetail(data);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Could not clone the policy."));
    } finally {
      setBusy(false);
    }
  }

  async function runDetailMutation(
    action: () => Promise<{ data: ActiveScanPolicyDetail }>,
    success: string,
  ) {
    setBusy(true);
    try {
      const { data } = await action();
      setDetail(data);
      toast.success(success);
      await load();
    } catch (error) {
      toast.error(errorMessage(error, "Policy operation failed."));
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft(
    versionId: string,
    body: UpdateActiveScanPolicyDraftRequest,
  ) {
    setBusy(true);
    try {
      await activeScanPoliciesApi.updateDraft(versionId, body);
      await refreshDetail();
      toast.success("Draft scanner configuration saved.");
    } catch (error) {
      toast.error(errorMessage(error, "Could not save the policy draft."));
    } finally {
      setBusy(false);
    }
  }

  const columns: ColumnDef<ActiveScanPolicy>[] = [
    {
      accessorKey: "displayName",
      header: "Policy",
      cell: ({ row }) => {
        const policy = row.original;
        return (
          <div className="flex min-w-64 items-center gap-3">
            <span
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-2xl shadow-sm",
                policy.status === "ARCHIVED"
                  ? "bg-muted text-muted-foreground"
                  : "bg-primary text-primary-foreground",
              )}
            >
              <ShieldCheck className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">
                {policy.displayName}
              </p>
              <p className="max-w-sm truncate text-xs text-muted-foreground">
                {policy.description || policy.catalogKey}
              </p>
            </div>
          </div>
        );
      },
    },
    {
      accessorKey: "source",
      header: "Source",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={cn("text-xs", SOURCE_CLASS[row.original.source])}
        >
          {row.original.source === "ZAP_EXTERNAL"
            ? "ZAP external"
            : row.original.source.toLowerCase()}
        </Badge>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => (
        <Badge
          variant="outline"
          className={cn(
            "text-xs capitalize",
            STATUS_CLASS[row.original.status],
          )}
        >
          {row.original.status.toLowerCase()}
        </Badge>
      ),
    },
    {
      id: "version",
      header: "Versions",
      cell: ({ row }) => {
        const { draftVersion, publishedVersion } = row.original;
        return draftVersion || publishedVersion ? (
          <div className="flex flex-col items-start gap-1.5">
            {draftVersion ? (
              <Badge
                variant="outline"
                className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              >
                v{draftVersion.version} · draft
              </Badge>
            ) : null}
            {publishedVersion ? (
              <Badge
                variant="outline"
                className="border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
              >
                v{publishedVersion.version} · published
              </Badge>
            ) : null}
          </div>
        ) : (
          <span className="text-sm text-muted-foreground">—</span>
        );
      },
    },
    {
      id: "rules",
      header: "Rules",
      cell: ({ row }) => (
        <div className="space-y-1 text-sm">
          <p className="flex items-center gap-1.5">
            <ShieldCheck className="size-4 text-green-600" />
            {row.original.latestVersion?.runnableRuleCount ?? 0} runnable
          </p>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Boxes className="size-3.5" />
            {row.original.latestVersion?.ruleCount ?? 0} available
          </p>
        </div>
      ),
    },
    {
      id: "binding",
      header: "Runtime binding",
      cell: ({ row }) => (
        <div className="max-w-48 space-y-1 text-xs text-muted-foreground">
          <p className="flex items-center gap-1.5 truncate">
            <FileLock2 className="size-3.5 shrink-0" />
            {row.original.readOnly ? "Read-only source" : "Managed custom"}
          </p>
          <p className="flex items-center gap-1.5 truncate font-mono">
            <GitBranch className="size-3.5 shrink-0" />
            {row.original.latestVersion?.inventoryFingerprint.slice(0, 10) ??
              "No version"}
          </p>
        </div>
      ),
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
    {
      id: "actions",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => {
        const policy = row.original;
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
                  disabled={busy}
                  aria-label={`Actions for ${policy.displayName}`}
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <MoreHorizontal className="size-4" />
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => void openDetail(policy.id)}>
                  <Eye className="size-4" /> View details
                </DropdownMenuItem>
                {isAdmin &&
                policy.status === "ACTIVE" &&
                policy.publishedVersion ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem onSelect={() => setCloneSource(policy)}>
                      <Copy className="size-4" /> Clone policy
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Active Scan Policies
          </h1>
          <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">
            Synchronize real ZAP policies, inspect their scanner inventory, and
            publish immutable custom versions. This catalogue does not enable
            attack execution.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw className="size-4" /> Refresh
          </Button>
          {isAdmin && (
            <Button
              size="sm"
              disabled={busy}
              onClick={() => void syncCatalog()}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <DatabaseZap className="size-4" />
              )}
              Sync ZAP
            </Button>
          )}
        </div>
      </div>

      <Card className="animate-fade-in-up bg-card/80 shadow-sm">
        <CardContent className="p-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                className="h-10 pl-9"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search policies by name, ZAP binding, description..."
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={source}
                onValueChange={(value) =>
                  setSource(value as ActiveScanPolicySource | "ALL")
                }
              >
                <SelectTrigger className="h-10 w-[150px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All sources</SelectItem>
                  <SelectItem value="OFFICIAL">Official</SelectItem>
                  <SelectItem value="CUSTOM">Custom</SelectItem>
                  <SelectItem value="ZAP_EXTERNAL">ZAP external</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={status}
                onValueChange={(value) =>
                  setStatus(value as ActiveScanPolicyStatus | "ALL")
                }
              >
                <SelectTrigger className="h-10 w-[142px]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All statuses</SelectItem>
                  <SelectItem value="ACTIVE">Active</SelectItem>
                  <SelectItem value="ARCHIVED">Archived</SelectItem>
                </SelectContent>
              </Select>
              <ToggleGroup
                type="single"
                value={viewMode}
                onValueChange={(value) => {
                  if (value) setViewMode(value as PolicyViewMode);
                }}
                variant="outline"
                size="sm"
                spacing={0}
                aria-label="Active Scan policy view"
                className="rounded-2xl"
              >
                <ToggleGroupItem
                  value="cards"
                  aria-label="Cards view"
                  className="h-10 gap-1.5"
                >
                  <LayoutGrid className="size-4" />
                  <span className="hidden sm:inline">Cards</span>
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="table"
                  aria-label="Table view"
                  className="h-10 gap-1.5"
                >
                  <Table2 className="size-4" />
                  <span className="hidden sm:inline">Table</span>
                </ToggleGroupItem>
              </ToggleGroup>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <span>
                {loading
                  ? "Loading policies..."
                  : `${filtered.length} of ${policies.length} policy(ies)`}
              </span>
              {!loading ? (
                <>
                  <Badge variant="outline">{policyStats.active} active</Badge>
                  <Badge
                    variant="outline"
                    className="border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
                  >
                    {policyStats.launchable} launchable
                  </Badge>
                  <Badge
                    variant="outline"
                    className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                  >
                    {policyStats.draftOnly} draft only
                  </Badge>
                  {policyStats.archived > 0 ? (
                    <Badge variant="outline">
                      {policyStats.archived} archived
                    </Badge>
                  ) : null}
                </>
              ) : null}
            </div>
            <span className="hidden sm:inline">
              {viewMode === "cards"
                ? "Cards highlight policy readiness and runtime binding."
                : "Table view keeps sorting and column controls."}
            </span>
          </div>
        </CardContent>
      </Card>

      {viewMode === "cards" ? (
        <PolicyCardsView
          policies={filtered}
          loading={loading}
          busy={busy}
          isAdmin={isAdmin}
          onOpenDetail={openDetail}
          onClone={setCloneSource}
        />
      ) : (
        <DataTable
          columns={columns}
          data={filtered}
          getRowId={(policy) => policy.id}
          loading={loading}
          emptyType="policies"
          onRowClick={(policy) => void openDetail(policy.id)}
        />
      )}

      <PolicyDetailSheet
        open={selectedId != null}
        detail={detail}
        compatibleGuardrails={guardrails.filter((guardrail) =>
          guardrail.latestVersion?.compatiblePolicyFamilies.includes(
            detail?.familyKey ?? "",
          ),
        )}
        loading={detailLoading}
        busy={busy}
        isAdmin={isAdmin}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedId(null);
            setDetail(null);
          }
        }}
        onRefresh={refreshDetail}
        onClone={() => detail && setCloneSource(detail)}
        onCreateDraft={() =>
          runDetailMutation(
            () => activeScanPoliciesApi.createDraft(detail!.id),
            "New policy draft created.",
          )
        }
        onSaveDraft={saveDraft}
        onPublish={(versionId) =>
          runDetailMutation(
            () => activeScanPoliciesApi.publish(versionId),
            "Policy version published.",
          )
        }
        onUpdateMetadata={(body) =>
          runDetailMutation(
            () => activeScanPoliciesApi.updateMetadata(detail!.id, body),
            "Policy metadata saved.",
          )
        }
        onArchive={() =>
          runDetailMutation(
            () => activeScanPoliciesApi.archive(detail!.id),
            "Policy archived.",
          )
        }
      />

      <ClonePolicyDialog
        policy={cloneSource}
        open={cloneSource != null}
        busy={busy}
        onOpenChange={(open) => {
          if (!open) setCloneSource(null);
        }}
        onSubmit={clonePolicy}
      />
    </div>
  );
}

function PolicyCardsView({
  policies,
  loading,
  busy,
  isAdmin,
  onOpenDetail,
  onClone,
}: {
  policies: ActiveScanPolicy[];
  loading: boolean;
  busy: boolean;
  isAdmin: boolean;
  onOpenDetail: (id: string) => void | Promise<void>;
  onClone: (policy: ActiveScanPolicy) => void;
}) {
  const [page, setPage] = React.useState(0);
  const [pageSize, setPageSize] = React.useState(9);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Card key={index} className="animate-fade-in-up">
            <CardHeader className="gap-4">
              <div className="flex items-center justify-between">
                <Skeleton className="size-11 rounded-2xl" />
                <Skeleton className="h-7 w-20 rounded-xl" />
              </div>
              <div className="space-y-2">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-4 w-full" />
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <Skeleton className="h-7 w-40" />
              <Skeleton className="h-24 w-full rounded-2xl" />
              <Skeleton className="h-9 w-full rounded-xl" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (policies.length === 0) return <EmptyState type="policies" />;

  const pageCount = Math.max(1, Math.ceil(policies.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pagedPolicies = policies.slice(
    safePage * pageSize,
    (safePage + 1) * pageSize,
  );

  return (
    <div className="space-y-4">
      <div className="stagger-pop grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {pagedPolicies.map((policy) => {
          const version = policy.latestVersion;
          const archived = policy.status === "ARCHIVED";
          return (
            <Card
              key={policy.id}
              role="button"
              tabIndex={0}
              onClick={(event) => {
                if (
                  (event.target as HTMLElement).closest("[data-no-row-click]")
                )
                  return;
                void onOpenDetail(policy.id);
              }}
              onKeyDown={(event) => {
                if (event.target !== event.currentTarget) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  void onOpenDetail(policy.id);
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
                    <ShieldCheck className="size-5" />
                  </span>
                  <div className="flex items-center gap-1" data-no-row-click>
                    <Badge
                      variant="outline"
                      className={cn("text-xs", SOURCE_CLASS[policy.source])}
                    >
                      {policy.source === "ZAP_EXTERNAL"
                        ? "ZAP external"
                        : policy.source.toLowerCase()}
                    </Badge>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={busy}
                          aria-label={`Actions for ${policy.displayName}`}
                        >
                          {busy ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <MoreHorizontal className="size-4" />
                          )}
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          onSelect={() => void onOpenDetail(policy.id)}
                        >
                          <Eye className="size-4" /> View details
                        </DropdownMenuItem>
                        {isAdmin &&
                        policy.status === "ACTIVE" &&
                        policy.publishedVersion ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => onClone(policy)}>
                              <Copy className="size-4" /> Clone policy
                            </DropdownMenuItem>
                          </>
                        ) : null}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>

                <div className="min-w-0">
                  <CardTitle className="truncate text-base">
                    {policy.displayName}
                  </CardTitle>
                  <CardDescription className="mt-1 line-clamp-2 min-h-10">
                    {policy.description || policy.catalogKey}
                  </CardDescription>
                </div>
              </CardHeader>

              <CardContent className="flex flex-1 flex-col gap-4">
                <div className="flex flex-wrap gap-2">
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs capitalize",
                      STATUS_CLASS[policy.status],
                    )}
                  >
                    {policy.status.toLowerCase()}
                  </Badge>
                  {policy.draftVersion ? (
                    <Badge
                      variant="outline"
                      className="border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
                    >
                      v{policy.draftVersion.version} · draft
                    </Badge>
                  ) : null}
                  {policy.publishedVersion ? (
                    <Badge
                      variant="outline"
                      className="border-green-500/30 bg-green-500/10 text-xs text-green-700 dark:text-green-300"
                    >
                      v{policy.publishedVersion.version} · published
                    </Badge>
                  ) : null}
                  {!policy.draftVersion && !policy.publishedVersion ? (
                    <Badge variant="outline" className="text-xs">
                      No current version
                    </Badge>
                  ) : null}
                </div>

                <div className="rounded-2xl border bg-muted/25 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-sm text-muted-foreground">
                      <ShieldCheck className="size-4 text-green-600" />
                      {version?.runnableRuleCount ?? 0} runnable
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">
                      {version?.inventoryFingerprint.slice(0, 8) ?? "—"}
                    </span>
                  </div>
                  <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
                    <Boxes className="size-3.5" /> {version?.ruleCount ?? 0}
                    scanner rules available
                  </p>
                  <div className="mt-3 flex items-center justify-between gap-3 border-t pt-3">
                    <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                      <FileLock2 className="size-3.5 shrink-0" />
                      <span className="truncate">
                        {policy.readOnly
                          ? "Read-only source"
                          : "Managed custom policy"}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                      <Clock3 className="size-3.5" />
                      {new Date(policy.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>

                <div
                  className="mt-auto flex items-center gap-2"
                  data-no-row-click
                >
                  <Button
                    type="button"
                    size="sm"
                    className="flex-1"
                    onClick={() => void onOpenDetail(policy.id)}
                  >
                    <Eye className="size-4" /> Details
                  </Button>
                  {isAdmin &&
                  policy.status === "ACTIVE" &&
                  policy.publishedVersion ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => onClone(policy)}
                    >
                      <Copy className="size-4" /> Clone
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card px-3 py-2">
        <div className="text-sm text-muted-foreground">
          {policies.length} card(s)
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
