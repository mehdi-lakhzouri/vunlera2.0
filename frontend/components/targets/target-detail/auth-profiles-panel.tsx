"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
} from "lucide-react";

import { ApiError } from "@/lib/api/client";
import { authProfilesApi } from "@/lib/api/endpoints";
import type {
  AuthCredentialSummary,
  AuthProfile,
  AuthProfileConfigInput,
  AuthProfileLiveVerifyResult,
  AuthProfileVersion,
  Scope,
} from "@/lib/api/types";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AuthProfileConfigForm,
  DEFAULT_AUTH_PROFILE_CONFIG,
  validateAuthProfileConfigInput,
} from "./auth-profile-config-form";
import { CreateAuthProfileDialog } from "./create-auth-profile-dialog";

const VERSION_STATUS_CLASS = {
  DRAFT:
    "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  PUBLISHED:
    "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300",
  ARCHIVED: "border-muted-foreground/20 bg-muted text-muted-foreground",
} as const;

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export function EmptyAuthProfiles({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed p-10 text-center">
      <div className="rounded-2xl bg-muted p-3 text-muted-foreground">
        <ShieldQuestion className="size-6" />
      </div>
      <div>
        <p className="font-medium">No authentication profiles yet</p>
        <p className="text-sm text-muted-foreground">
          Create and publish a profile to unlock authenticated scans for this
          target.
        </p>
      </div>
      <Button size="sm" onClick={onCreate}>
        <Plus className="size-4" />
        New profile
      </Button>
    </div>
  );
}

export function AuthProfilesPanel({
  targetId,
  scopes,
  profiles,
  loading,
  onChange,
}: {
  targetId: string;
  scopes: Scope[];
  profiles: AuthProfile[];
  loading: boolean;
  onChange: () => void | Promise<void>;
}) {
  const [createOpen, setCreateOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  async function createProfile(body: {
    name: string;
    config: AuthProfileConfigInput;
  }) {
    setBusy(true);
    try {
      await authProfilesApi.create({
        targetId,
        name: body.name,
        config: body.config,
      });
      toast.success("Authentication profile created as a draft.");
      setCreateOpen(false);
      await onChange();
    } catch (error) {
      toast.error(errorMessage(error, "Could not create the profile."));
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Publish a profile to make it selectable when launching a passive or
          active scan.
        </p>
        <Button size="sm" onClick={() => setCreateOpen(true)}>
          <Plus className="size-4" />
          New profile
        </Button>
      </div>

      {profiles.length === 0 ? (
        <EmptyAuthProfiles onCreate={() => setCreateOpen(true)} />
      ) : (
        <div className="grid gap-4">
          {profiles.map((profile) => (
            <AuthProfileCard
              key={profile.id}
              profile={profile}
              targetId={targetId}
              scopes={scopes}
              onChange={onChange}
            />
          ))}
        </div>
      )}

      <CreateAuthProfileDialog
        open={createOpen}
        busy={busy}
        onOpenChange={setCreateOpen}
        onSubmit={createProfile}
      />
    </div>
  );
}

function AuthProfileCard({
  profile,
  targetId,
  scopes,
  onChange,
}: {
  profile: AuthProfile;
  targetId: string;
  scopes: Scope[];
  onChange: () => void | Promise<void>;
}) {
  const [addVersionOpen, setAddVersionOpen] = React.useState(false);
  const [editingVersion, setEditingVersion] =
    React.useState<AuthProfileVersion | null>(null);
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const versions = [...profile.versions].sort(
    (a, b) => b.revision - a.revision,
  );
  const isArchived = profile.status === "ARCHIVED";

  async function addVersion(config: AuthProfileConfigInput) {
    setBusy(true);
    try {
      await authProfilesApi.addVersion(profile.id, { config });
      toast.success("New draft version added.");
      setAddVersionOpen(false);
      await onChange();
    } catch (error) {
      toast.error(errorMessage(error, "Could not add a new version."));
    } finally {
      setBusy(false);
    }
  }

  async function updateDraft(versionId: string, config: AuthProfileConfigInput) {
    setBusy(true);
    try {
      await authProfilesApi.updateDraft(versionId, { config });
      toast.success("Draft updated.");
      setEditingVersion(null);
      await onChange();
    } catch (error) {
      toast.error(errorMessage(error, "Could not update the draft."));
    } finally {
      setBusy(false);
    }
  }

  async function publish(versionId: string) {
    setBusy(true);
    try {
      await authProfilesApi.publish(versionId);
      toast.success("Version published.");
      await onChange();
    } catch (error) {
      toast.error(errorMessage(error, "Could not publish this version."));
    } finally {
      setBusy(false);
    }
  }

  /** Soft delete: archives the profile (existing scan history is unaffected). */
  async function deleteProfile() {
    setBusy(true);
    try {
      await authProfilesApi.archive(profile.id);
      toast.success("Profile deleted.");
      await onChange();
    } catch (error) {
      toast.error(errorMessage(error, "Could not delete the profile."));
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  }

  return (
    <Card className="border-muted bg-background/70">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-3">
        <div>
          <CardTitle className="flex items-center gap-2 text-sm">
            <KeyRound className="size-4" />
            {profile.name}
          </CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">
            {versions.length} version{versions.length === 1 ? "" : "s"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={
              isArchived
                ? "bg-muted text-muted-foreground"
                : "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
            }
          >
            {isArchived ? "DELETED" : profile.status}
          </Badge>
          {!isArchived && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => setAddVersionOpen(true)}
            >
              <Plus className="size-4" />
              Add version
            </Button>
          )}
          {!isArchived && (
            <Button
              size="sm"
              variant="outline"
              className="text-destructive"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 className="size-4" />
              Delete
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {versions.map((version) => (
          <AuthProfileVersionRow
            key={version.id}
            version={version}
            targetId={targetId}
            scopes={scopes}
            profileArchived={isArchived}
            busy={busy}
            onPublish={() => publish(version.id)}
            onEdit={() => setEditingVersion(version)}
          />
        ))}
      </CardContent>

      <Dialog open={addVersionOpen} onOpenChange={setAddVersionOpen}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add a new version</DialogTitle>
            <DialogDescription>
              Creates a new immutable draft revision for {profile.name}. A
              fresh credential is required — nothing is carried forward.
              Publish it to replace the currently published version.
            </DialogDescription>
          </DialogHeader>
          <VersionConfigForm
            key={addVersionOpen ? "open" : "closed"}
            busy={busy}
            onSubmit={addVersion}
            starterConfig={versionToConfigInput(versions[0])}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingVersion !== null}
        onOpenChange={(open) => !open && setEditingVersion(null)}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit draft — r{editingVersion?.revision}</DialogTitle>
            <DialogDescription>
              Changes overwrite this draft in place. Leave the credential
              section untouched to keep the one already configured.
            </DialogDescription>
          </DialogHeader>
          {editingVersion ? (
            <VersionConfigForm
              key={editingVersion.id}
              busy={busy}
              onSubmit={(config) => updateDraft(editingVersion.id, config)}
              starterConfig={versionToConfigInput(editingVersion)}
              existingUsername={editingVersion.credentialUsername}
              existingSecret={editingVersion.credentialSecret}
              allowEmptyCredential
              submitLabel="Save draft"
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete this profile?"
        description="It stops being selectable for new scans. Existing scan history and evidence are unaffected. This can be reversed only by an administrator directly in the database."
        confirmLabel="Delete"
        destructive
        onConfirm={deleteProfile}
      />
    </Card>
  );
}

function VersionConfigForm({
  starterConfig,
  busy,
  onSubmit,
  existingUsername = null,
  existingSecret = null,
  allowEmptyCredential = false,
  submitLabel = "Add draft version",
}: {
  starterConfig: AuthProfileConfigInput | null;
  busy: boolean;
  onSubmit: (config: AuthProfileConfigInput) => Promise<void>;
  existingUsername?: AuthCredentialSummary | null;
  existingSecret?: AuthCredentialSummary | null;
  allowEmptyCredential?: boolean;
  submitLabel?: string;
}) {
  const [config, setConfig] = React.useState<AuthProfileConfigInput>(
    starterConfig ?? DEFAULT_AUTH_PROFILE_CONFIG,
  );
  const errors = validateAuthProfileConfigInput(config, {
    allowEmptyCredential,
  });

  return (
    <>
      <div className="space-y-4">
        <AuthProfileConfigForm
          value={config}
          onChange={setConfig}
          disabled={busy}
          existingUsername={existingUsername}
          existingSecret={existingSecret}
        />
        {errors.length > 0 ? (
          <Alert className="border-amber-500/30 bg-amber-500/5">
            <AlertDescription>
              <ul className="list-disc space-y-0.5 pl-4 text-xs">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        ) : null}
      </div>
      <DialogFooter>
        <Button
          disabled={busy || errors.length > 0}
          onClick={() => void onSubmit(config)}
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </>
  );
}

/**
 * Seeds "Add version" / "Edit draft" with an existing version's config. Secret
 * REFERENCES (advanced `env:` mode) are safe to prefill — they're just variable
 * names. A MANAGED (encrypted) credential has nothing safe to prefill; the
 * caller passes `existingUsername`/`existingSecret` separately so the form can
 * show "Credential configured" without ever needing the plaintext.
 */
function versionToConfigInput(
  version: AuthProfileVersion | undefined,
): AuthProfileConfigInput | null {
  if (!version) return null;
  return {
    authMethod: version.authMethod,
    sessionManagement: version.sessionManagement as AuthProfileConfigInput["sessionManagement"],
    verificationStrategy:
      version.verificationStrategy as AuthProfileConfigInput["verificationStrategy"],
    loginPageUrl: version.loginPageUrl ?? undefined,
    loginUrl: version.loginUrl ?? undefined,
    loginRequestData: version.loginRequestData ?? undefined,
    browserId: version.browserId ?? undefined,
    loginPageWait: version.loginPageWait ?? undefined,
    loggedInIndicator: version.loggedInIndicator ?? undefined,
    loggedOutIndicator: version.loggedOutIndicator ?? undefined,
    pollUrl: version.pollUrl ?? undefined,
    pollFrequency: version.pollFrequency ?? undefined,
    pollUnits: version.pollUnits ?? undefined,
    sessionHeaders: version.sessionHeaders ?? undefined,
    // Only the advanced (ENV) mode's ref is ever safe to prefill — it's a
    // variable name, not a value. A MANAGED credential prefills nothing.
    // Optional chaining: defends against an older backend build that hasn't
    // been restarted yet and still returns the pre-redaction shape.
    credentialUsernameRef:
      version.credentialUsername?.mode === "ENV"
        ? (version.credentialUsername.ref ?? undefined)
        : undefined,
    credentialSecretRef:
      version.credentialSecret?.mode === "ENV"
        ? (version.credentialSecret.ref ?? undefined)
        : undefined,
  };
}

function AuthProfileVersionRow({
  version,
  targetId,
  scopes,
  profileArchived,
  busy,
  onPublish,
  onEdit,
}: {
  version: AuthProfileVersion;
  targetId: string;
  scopes: Scope[];
  profileArchived: boolean;
  busy: boolean;
  onPublish: () => void;
  onEdit: () => void;
}) {
  const activeScopes = scopes.filter((s) => s.status === "ACTIVE");
  const [scopeId, setScopeId] = React.useState(activeScopes[0]?.id ?? "");

  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">r{version.revision}</span>
          <Badge
            variant="outline"
            className={VERSION_STATUS_CLASS[version.status]}
          >
            {version.status}
          </Badge>
          <Badge variant="outline">{version.authMethod}</Badge>
          <Badge variant="outline">{version.sessionManagement}</Badge>
        </div>
        <div className="flex items-center gap-2">
          {version.status === "DRAFT" && !profileArchived ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={onEdit}>
              <Pencil className="size-4" />
              Edit
            </Button>
          ) : null}
          {version.status === "DRAFT" && !profileArchived ? (
            <Button size="sm" disabled={busy} onClick={onPublish}>
              <ShieldCheck className="size-4" />
              Publish
            </Button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={scopeId} onValueChange={setScopeId}>
          <SelectTrigger className="h-8 w-48 text-xs">
            <SelectValue
              placeholder={
                activeScopes.length === 0 ? "No active scope" : "Select scope"
              }
            />
          </SelectTrigger>
          <SelectContent>
            {activeScopes.map((scope) => (
              <SelectItem key={scope.id} value={scope.id}>
                {scope.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Keyed by scopeId (+ version.id via the parent's map key): switching
          scope or version always starts from a clean, untested state — never a
          stale "Verified" pill carried over from a different combination. */}
      <AuthProfileTestBlock
        key={scopeId}
        versionId={version.id}
        targetId={targetId}
        scopeId={scopeId}
      />

      {version.credentialConfigured ? (
        <p className="text-[11px] text-muted-foreground">
          Credential:{" "}
          {version.credentialUsername?.mode === "MANAGED"
            ? "Managed (encrypted)"
            : `${version.credentialUsername?.ref ?? "—"} / ${version.credentialSecret?.ref ?? "—"}`}
        </p>
      ) : null}
    </div>
  );
}

function AuthProfileTestBlock({
  versionId,
  targetId,
  scopeId,
}: {
  versionId: string;
  targetId: string;
  scopeId: string;
}) {
  const [testing, setTesting] = React.useState(false);
  const [result, setResult] = React.useState<AuthProfileLiveVerifyResult | null>(
    null,
  );
  const [testError, setTestError] = React.useState<string | null>(null);

  async function testAuthentication() {
    if (!scopeId) return;
    setTesting(true);
    setTestError(null);
    try {
      const { data } = await authProfilesApi.liveVerify(versionId, {
        targetId,
        scopeId,
      });
      setResult(data);
      if (!data.proven) setTestError(data.failureMessage ?? "Not proven.");
    } catch (error) {
      setResult(null);
      setTestError(errorMessage(error, "Authentication test failed."));
    } finally {
      setTesting(false);
    }
  }

  const verified = result?.proven === true;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          disabled={!scopeId || testing}
          onClick={() => void testAuthentication()}
        >
          {testing ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <ShieldQuestion className="size-4" />
          )}
          Test Authentication
        </Button>
        {result ? (
          <Badge
            variant="outline"
            className={
              verified
                ? "border-green-500/30 bg-green-500/10 text-green-600"
                : "border-destructive/40 text-destructive"
            }
          >
            {verified ? "VERIFIED" : "FAILED"}
          </Badge>
        ) : null}
      </div>

      {result ? (
        <Alert
          className={
            verified
              ? "border-green-500/30 bg-green-500/5"
              : "border-destructive/40"
          }
        >
          {verified ? (
            <CheckCircle2 className="size-4" />
          ) : (
            <AlertCircle className="size-4" />
          )}
          <AlertTitle>
            {verified ? "Authentication proven" : "Authentication not proven"}
          </AlertTitle>
          <AlertDescription className="space-y-2">
            <span className="block">
              {verified
                ? "Backend verification succeeded against the live ZAP daemon."
                : (result.failureMessage ??
                  "The backend could not prove the logged-in state.")}
            </span>
            <Separator />
            <span className="grid gap-1 text-xs">
              <span className="break-all font-mono">
                URL: {result.verificationUrl}
              </span>
              <span>
                Checked: {new Date(result.checkedAt).toLocaleTimeString()}
              </span>
            </span>
          </AlertDescription>
        </Alert>
      ) : testError ? (
        <Alert className="border-destructive/40">
          <AlertCircle className="size-4" />
          <AlertTitle>Test failed</AlertTitle>
          <AlertDescription>{testError}</AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
