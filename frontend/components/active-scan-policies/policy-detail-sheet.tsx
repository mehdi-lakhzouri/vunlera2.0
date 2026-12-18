"use client";

import * as React from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { activeScanPoliciesApi } from "@/lib/api/endpoints";
import type {
  ActiveScanGuardrail,
  ActiveScanPolicyDetail,
  ActiveScanPolicyVersion,
  ActiveScanPolicyVersionDiff,
  UpdateActiveScanPolicyDraftRequest,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";
import {
  Archive,
  Boxes,
  Clock3,
  Copy,
  FileLock2,
  FilePlus2,
  Fingerprint,
  GitBranch,
  GitCompare,
  Loader2,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
} from "lucide-react";
import { PolicyRuleEditor } from "./policy-rule-editor";

const SOURCE_CLASS = {
  OFFICIAL:
    "border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-blue-300",
  CUSTOM:
    "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
  ZAP_EXTERNAL:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
} as const;

export function PolicyDetailSheet({
  open,
  detail,
  compatibleGuardrails,
  loading,
  busy,
  isAdmin,
  onOpenChange,
  onRefresh,
  onClone,
  onCreateDraft,
  onSaveDraft,
  onPublish,
  onUpdateMetadata,
  onArchive,
}: {
  open: boolean;
  detail: ActiveScanPolicyDetail | null;
  compatibleGuardrails: ActiveScanGuardrail[];
  loading: boolean;
  busy: boolean;
  isAdmin: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh: () => Promise<void>;
  onClone: () => void;
  onCreateDraft: () => Promise<void>;
  onSaveDraft: (
    versionId: string,
    body: UpdateActiveScanPolicyDraftRequest,
  ) => Promise<void>;
  onPublish: (versionId: string) => Promise<void>;
  onUpdateMetadata: (body: {
    displayName?: string;
    description?: string;
  }) => Promise<void>;
  onArchive: () => Promise<void>;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="h-dvh w-full overflow-hidden p-0 sm:max-w-3xl">
        {loading || !detail ? (
          <div className="space-y-4 p-6">
            <SheetHeader className="p-0 pr-10">
              <SheetTitle>Policy details</SheetTitle>
              <SheetDescription>
                Loading immutable policy data…
              </SheetDescription>
            </SheetHeader>
            <Skeleton className="h-24 w-full rounded-2xl" />
            <Skeleton className="h-52 w-full rounded-2xl" />
          </div>
        ) : (
          <PolicyDetailContent
            key={`${detail.id}:${detail.versions.map((version) => `${version.id}-${version.status}`).join(",")}`}
            detail={detail}
            compatibleGuardrails={compatibleGuardrails}
            busy={busy}
            isAdmin={isAdmin}
            onRefresh={onRefresh}
            onClone={onClone}
            onCreateDraft={onCreateDraft}
            onSaveDraft={onSaveDraft}
            onPublish={onPublish}
            onUpdateMetadata={onUpdateMetadata}
            onArchive={onArchive}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function PolicyDetailContent({
  detail,
  compatibleGuardrails,
  busy,
  isAdmin,
  onRefresh,
  onClone,
  onCreateDraft,
  onSaveDraft,
  onPublish,
  onUpdateMetadata,
  onArchive,
}: {
  detail: ActiveScanPolicyDetail;
  compatibleGuardrails: ActiveScanGuardrail[];
  busy: boolean;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onClone: () => void;
  onCreateDraft: () => Promise<void>;
  onSaveDraft: (
    versionId: string,
    body: UpdateActiveScanPolicyDraftRequest,
  ) => Promise<void>;
  onPublish: (versionId: string) => Promise<void>;
  onUpdateMetadata: (body: {
    displayName?: string;
    description?: string;
  }) => Promise<void>;
  onArchive: () => Promise<void>;
}) {
  const preferred =
    detail.versions.find((version) => version.status === "DRAFT") ??
    detail.versions[0];
  const [selectedVersionId, setSelectedVersionId] = React.useState(
    preferred?.id ?? "",
  );
  const [displayName, setDisplayName] = React.useState(detail.displayName);
  const [description, setDescription] = React.useState(
    detail.description ?? "",
  );
  const selected =
    detail.versions.find((version) => version.id === selectedVersionId) ??
    preferred;
  const hasDraft = detail.versions.some(
    (version) => version.status === "DRAFT",
  );
  const canEdit =
    isAdmin && detail.source === "CUSTOM" && detail.status === "ACTIVE";

  return (
    <>
      <SheetHeader className="border-b bg-muted/25 p-6 pr-12">
        <div className="flex items-start gap-4">
          <span
            className={cn(
              "flex size-14 shrink-0 items-center justify-center rounded-2xl shadow-sm",
              detail.status === "ARCHIVED"
                ? "bg-muted text-muted-foreground"
                : "bg-primary text-primary-foreground",
            )}
          >
            <ShieldCheck className="size-7" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <SheetTitle className="truncate text-xl">
                {detail.displayName}
              </SheetTitle>
              <Badge
                variant="outline"
                className={cn("capitalize", SOURCE_CLASS[detail.source])}
              >
                {detail.source === "ZAP_EXTERNAL"
                  ? "ZAP external"
                  : detail.source.toLowerCase()}
              </Badge>
            </div>
            <SheetDescription className="mt-1 truncate font-mono text-xs">
              {detail.catalogKey}
            </SheetDescription>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="text-xs capitalize">
                {detail.status.toLowerCase()}
              </Badge>
              {detail.draftVersion ? (
                <Badge
                  variant="outline"
                  className="border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
                >
                  v{detail.draftVersion.version} · draft
                </Badge>
              ) : null}
              {detail.publishedVersion ? (
                <Badge
                  variant="outline"
                  className="border-green-500/30 bg-green-500/10 text-xs text-green-700 dark:text-green-300"
                >
                  v{detail.publishedVersion.version} · published
                </Badge>
              ) : null}
              {detail.zapPolicyName ? (
                <Badge variant="secondary" className="text-xs">
                  ZAP: {detail.zapPolicyName}
                </Badge>
              ) : null}
            </div>
          </div>
        </div>
      </SheetHeader>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="space-y-5 p-6">
          {detail.status === "ARCHIVED" ? (
            <div className="rounded-2xl border border-orange-500/30 bg-orange-500/10 px-3 py-2 text-sm text-orange-700 dark:text-orange-300">
              This policy is archived and cannot be selected for a new launch.
            </div>
          ) : null}

          {hasDraft ? (
            <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
              <FilePlus2 className="mt-0.5 size-4 shrink-0 text-amber-600" />
              <div>
                <p className="font-medium text-amber-700 dark:text-amber-300">
                  Draft v{detail.draftVersion?.version} is ready to edit
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  This is a new CUSTOM policy created from the source snapshot.
                  Edit its scanner rules below, then publish it before selecting
                  it in an Active Scan launch.
                </p>
              </div>
            </div>
          ) : null}

          <Tabs
            defaultValue={hasDraft ? "versions" : "overview"}
            className="w-full"
          >
            <TabsList className="grid h-9 w-full grid-cols-3">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="versions">Versions & rules</TabsTrigger>
              <TabsTrigger value="guardrails">Guardrails</TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-4 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Policy brief</CardTitle>
                  <CardDescription>
                    Source, ownership and immutable catalogue identity.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">
                      Description
                    </p>
                    <p className="text-sm leading-6">
                      {detail.description || (
                        <span className="text-muted-foreground">
                          No description provided.
                        </span>
                      )}
                    </p>
                  </div>
                  <Separator />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SheetDetailField
                      label="Family"
                      value={detail.familyKey}
                      mono
                      icon={<GitBranch className="size-3.5" />}
                    />
                    <SheetDetailField
                      label="Scanner rules"
                      value={String(detail.latestVersion?.ruleCount ?? 0)}
                      icon={<Boxes className="size-3.5" />}
                    />
                    <SheetDetailField
                      label="Source mode"
                      value={detail.readOnly ? "Read-only" : "Managed custom"}
                      icon={<FileLock2 className="size-3.5" />}
                    />
                    <SheetDetailField
                      label="Last synchronized"
                      value={
                        detail.lastSyncedAt
                          ? new Date(detail.lastSyncedAt).toLocaleString()
                          : "Application managed"
                      }
                      icon={<Clock3 className="size-3.5" />}
                    />
                  </div>
                </CardContent>
              </Card>

              {canEdit ? (
                <Card>
                  <CardHeader>
                    <CardTitle>Policy metadata</CardTitle>
                    <CardDescription>
                      Update the managed display information; versions remain
                      immutable.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="policy-name">Policy name</Label>
                        <Input
                          id="policy-name"
                          maxLength={160}
                          value={displayName}
                          onChange={(event) =>
                            setDisplayName(event.target.value)
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="policy-description">Description</Label>
                        <Textarea
                          id="policy-description"
                          maxLength={2000}
                          value={description}
                          onChange={(event) =>
                            setDescription(event.target.value)
                          }
                        />
                      </div>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy || displayName.trim().length === 0}
                      onClick={() =>
                        void onUpdateMetadata({
                          displayName: displayName.trim(),
                          description: description.trim(),
                        })
                      }
                    >
                      <Save className="size-4" /> Save metadata
                    </Button>
                  </CardContent>
                </Card>
              ) : null}
            </TabsContent>

            <TabsContent value="versions" className="mt-4 space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>Version inventory</CardTitle>
                  <CardDescription>
                    Select a frozen version to inspect or edit the current
                    draft.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <Label>Version</Label>
                    <Select
                      value={selected?.id}
                      onValueChange={setSelectedVersionId}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {detail.versions.map((version) => (
                          <SelectItem key={version.id} value={version.id}>
                            v{version.version} · {version.status} ·{" "}
                            {version.ruleCount} rules
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {selected ? <VersionSummary version={selected} /> : null}
                </CardContent>
              </Card>

              {selected ? (
                <VersionDiffReview
                  version={selected}
                  publishedVersionId={detail.publishedVersion?.id ?? null}
                  canRollback={
                    canEdit &&
                    selected.status !== "DRAFT" &&
                    selected.id !== detail.publishedVersion?.id
                  }
                  busy={busy}
                  onRefresh={onRefresh}
                />
              ) : null}

              {selected?.status === "DRAFT" && canEdit ? (
                <PolicyRuleEditor
                  key={selected.id}
                  version={selected}
                  busy={busy}
                  onSave={(body) => onSaveDraft(selected.id, body)}
                  onPublish={() => onPublish(selected.id)}
                />
              ) : selected ? (
                <ReadOnlyRules version={selected} />
              ) : (
                <div className="rounded-2xl border p-8 text-center text-sm text-muted-foreground">
                  This policy has no synchronized version.
                </div>
              )}
            </TabsContent>

            <TabsContent value="guardrails" className="mt-4 space-y-4">
              <CompatibleGuardrails guardrails={compatibleGuardrails} />
            </TabsContent>
          </Tabs>
        </div>
      </div>

      <SheetFooter className="border-t bg-background p-4">
        <div className="flex w-full flex-col gap-2 sm:flex-row">
          <Button
            variant="outline"
            className="flex-1"
            disabled={busy}
            onClick={() => void onRefresh()}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <RefreshCw className="size-4" />
            )}
            Refresh
          </Button>
          {isAdmin && detail.status === "ACTIVE" && detail.publishedVersion ? (
            <Button className="flex-1" disabled={busy} onClick={onClone}>
              <Copy className="size-4" /> Clone
            </Button>
          ) : null}
          {canEdit && !hasDraft ? (
            <Button
              variant="outline"
              className="flex-1"
              disabled={busy}
              onClick={() => void onCreateDraft()}
            >
              <FilePlus2 className="size-4" /> New draft
            </Button>
          ) : null}
          {canEdit ? (
            <Button
              variant="outline"
              className="flex-1 text-destructive"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Archive ${detail.displayName}?`)) {
                  void onArchive();
                }
              }}
            >
              <Archive className="size-4" /> Archive
            </Button>
          ) : null}
        </div>
      </SheetFooter>
    </>
  );
}

function CompatibleGuardrails({
  guardrails,
}: {
  guardrails: ActiveScanGuardrail[];
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Compatible guardrails</CardTitle>
        <CardDescription>
          Published envelopes controlling where and how aggressively this policy
          may run.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {guardrails.length === 0 ? (
          <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-400">
            No published guardrail matches this policy family. Launch remains
            blocked.
          </div>
        ) : (
          guardrails.map((guardrail) => {
            const version = guardrail.latestVersion;
            if (!version) return null;
            return (
              <div
                key={guardrail.id}
                className="space-y-3 rounded-2xl border bg-muted/15 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">{guardrail.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {guardrail.code} · revision {version.revision}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      version.requiresApproval
                        ? "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                        : "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
                    }
                  >
                    {version.requiresApproval ? "Approval required" : "Bounded"}
                  </Badge>
                </div>
                <div className="grid gap-2 text-xs sm:grid-cols-3">
                  <Meta
                    label="Environments"
                    value={version.permittedEnvironments.join(", ")}
                  />
                  <Meta
                    label="Strength"
                    value={`${version.defaultAttackStrength} → ${version.maxAttackStrength}`}
                  />
                  <Meta
                    label="Candidates"
                    value={`max ${version.candidateCap}`}
                  />
                  <Meta
                    label="Scan duration"
                    value={`${version.defaultScanDurationMinutes} → ${version.maxScanDurationMinutes} min`}
                  />
                  <Meta
                    label="Threads / host"
                    value={`${version.defaultThreadsPerHost} → ${version.maxThreadsPerHost}`}
                  />
                  <Meta
                    label="Rate"
                    value={`${version.defaultRequestsPerSecond} → ${version.maxRequestsPerSecond} rps`}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {version.allowedHttpMethods.map((method) => (
                    <Badge key={method} variant="outline">
                      {method}
                    </Badge>
                  ))}
                  {version.allowedInputVectors.map((vector) => (
                    <Badge key={vector} variant="secondary">
                      {vector}
                    </Badge>
                  ))}
                </div>
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Publish-review / version-comparison. Fetches the structured diff of the selected
 * version against the current published version on demand, and (for admins) offers a
 * rollback that restores a prior version as a new immutable published one.
 */
function VersionDiffReview({
  version,
  publishedVersionId,
  canRollback,
  busy,
  onRefresh,
}: {
  version: ActiveScanPolicyVersion;
  publishedVersionId: string | null;
  canRollback: boolean;
  busy: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [diff, setDiff] = React.useState<ActiveScanPolicyVersionDiff | null>(
    null,
  );
  const [loading, setLoading] = React.useState(false);
  const [rolling, setRolling] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const isPublished = version.id === publishedVersionId;
  const canCompare = publishedVersionId != null && !isPublished;

  const compare = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await activeScanPoliciesApi.diff(version.id);
      setDiff(data);
    } catch {
      setError("Could not load the comparison.");
    } finally {
      setLoading(false);
    }
  };

  const rollback = async () => {
    if (!window.confirm(`Restore v${version.version} as the published version?`))
      return;
    setRolling(true);
    setError(null);
    try {
      await activeScanPoliciesApi.rollback(version.id);
      await onRefresh();
    } catch {
      setError("Rollback failed.");
    } finally {
      setRolling(false);
    }
  };

  if (isPublished) {
    return (
      <div className="rounded-2xl border border-green-500/30 bg-green-500/5 px-3 py-2 text-xs text-green-700 dark:text-green-300">
        This is the current published version.
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Publish review</CardTitle>
        <CardDescription>
          Compare this version against the current published version before
          publishing or restoring it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!canCompare || loading}
            onClick={() => void compare()}
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <GitCompare className="size-4" />
            )}
            Compare with published
          </Button>
          {canRollback ? (
            <Button
              size="sm"
              variant="outline"
              disabled={busy || rolling}
              onClick={() => void rollback()}
            >
              {rolling ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <RotateCcw className="size-4" />
              )}
              Restore this version
            </Button>
          ) : null}
        </div>

        {!canCompare ? (
          <p className="text-xs text-muted-foreground">
            No published version to compare against yet.
          </p>
        ) : null}
        {error ? (
          <p className="text-xs text-destructive">{error}</p>
        ) : null}

        {diff ? (
          diff.identical ? (
            <div className="rounded-2xl border px-3 py-2 text-xs text-muted-foreground">
              No differences from the published version.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                <Badge className="border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300">
                  +{diff.added.length} added
                </Badge>
                <Badge className="border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300">
                  −{diff.removed.length} removed
                </Badge>
                <Badge className="border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                  ~{diff.changed.length} changed
                </Badge>
                <Badge variant="outline">
                  {diff.ruleCountBefore} → {diff.ruleCountAfter} rules
                </Badge>
              </div>
              {diff.defaultAttackStrength.changed ? (
                <p className="text-xs text-muted-foreground">
                  Default strength: {diff.defaultAttackStrength.before} →{" "}
                  <span className="font-medium text-foreground">
                    {diff.defaultAttackStrength.after}
                  </span>
                </p>
              ) : null}
              {diff.defaultAlertThreshold.changed ? (
                <p className="text-xs text-muted-foreground">
                  Default threshold: {diff.defaultAlertThreshold.before} →{" "}
                  <span className="font-medium text-foreground">
                    {diff.defaultAlertThreshold.after}
                  </span>
                </p>
              ) : null}
              {diff.changed.map((change) => (
                <div
                  key={change.id}
                  className="rounded-xl border bg-muted/10 px-2.5 py-1.5 text-xs"
                >
                  <span className="font-medium">{change.name}</span>{" "}
                  <span className="text-muted-foreground">({change.id})</span>:{" "}
                  {change.before.attackStrength}/{change.before.alertThreshold} →{" "}
                  <span className="font-medium">
                    {change.after.attackStrength}/{change.after.alertThreshold}
                  </span>
                </div>
              ))}
            </div>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}

function VersionSummary({ version }: { version: ActiveScanPolicyVersion }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <SheetDetailField
        label="Base ZAP policy"
        value={version.baseZapPolicyName ?? "—"}
      />
      <SheetDetailField
        label="Runnable scanner rules"
        value={`${version.runnableRuleCount} / ${version.ruleCount}`}
        icon={<Boxes className="size-3.5" />}
      />
      <SheetDetailField
        label="Default strength / threshold"
        value={`${version.defaultAttackStrength} / ${version.defaultAlertThreshold}`}
      />
      <SheetDetailField
        label="Fingerprint"
        value={version.inventoryFingerprint}
        mono
        icon={<Fingerprint className="size-3.5" />}
      />
    </div>
  );
}

function ReadOnlyRules({ version }: { version: ActiveScanPolicyVersion }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Scanner rules</CardTitle>
        <CardDescription>
          Immutable rule inventory for version {version.version}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {version.rules.map((rule) => (
          <div
            key={rule.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-muted/10 p-3 text-sm"
          >
            <div className="min-w-0">
              <p className="font-medium">{rule.name}</p>
              <p className="text-xs text-muted-foreground">
                {rule.id} · {rule.category || "Uncategorized"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge
                variant={
                  rule.enabled && rule.alertThreshold !== "OFF"
                    ? "secondary"
                    : "outline"
                }
              >
                {rule.enabled && rule.alertThreshold !== "OFF"
                  ? "Will run"
                  : "Off"}
              </Badge>
              <Badge variant="outline">{rule.attackStrength}</Badge>
              <Badge variant="outline">{rule.alertThreshold}</Badge>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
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
      <div
        className={cn(
          "mt-1 truncate text-sm font-medium capitalize",
          mono && "font-mono text-xs normal-case",
        )}
        title={typeof value === "string" ? value : undefined}
      >
        {value}
      </div>
    </div>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-background px-2.5 py-2">
      <p className="text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-medium text-foreground">{value}</p>
    </div>
  );
}
