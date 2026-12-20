"use client";

import * as React from "react";
import {
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
} from "lucide-react";

import type {
  AuthCredentialSummary,
  AuthProfile,
  AuthProfileConfigInput,
  AuthProfileVersion,
  Scope,
} from "@/lib/scanning/types";
import { PendingAction } from "@/components/scanning/pending-action";
import { Alert, AlertDescription } from "@/components/ui/alert";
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

function EmptyAuthProfiles({ onCreate }: { onCreate: () => void }) {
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
  scopes,
  profiles,
}: {
  scopes: Scope[];
  profiles: AuthProfile[];
}) {
  const [createOpen, setCreateOpen] = React.useState(false);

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
              scopes={scopes}
            />
          ))}
        </div>
      )}

      <CreateAuthProfileDialog open={createOpen} onOpenChange={setCreateOpen} />
    </div>
  );
}

function AuthProfileCard({
  profile,
  scopes,
}: {
  profile: AuthProfile;
  scopes: Scope[];
}) {
  const [addVersionOpen, setAddVersionOpen] = React.useState(false);
  const [editingVersion, setEditingVersion] =
    React.useState<AuthProfileVersion | null>(null);
  const versions = [...profile.versions].sort(
    (a, b) => b.revision - a.revision,
  );
  const isArchived = profile.status === "ARCHIVED";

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
              onClick={() => setAddVersionOpen(true)}
            >
              <Plus className="size-4" />
              Add version
            </Button>
          )}
          {!isArchived && (
            <PendingAction
              size="sm"
              variant="outline"
              className="text-destructive"
            >
              <Trash2 className="size-4" />
              Delete
            </PendingAction>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {versions.map((version) => (
          <AuthProfileVersionRow
            key={version.id}
            version={version}
            scopes={scopes}
            profileArchived={isArchived}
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
              starterConfig={versionToConfigInput(editingVersion)}
              existingUsername={editingVersion.credentialUsername}
              existingSecret={editingVersion.credentialSecret}
              allowEmptyCredential
              submitLabel="Save draft"
            />
          ) : null}
        </DialogContent>
      </Dialog>

    </Card>
  );
}

function VersionConfigForm({
  starterConfig,
  existingUsername = null,
  existingSecret = null,
  allowEmptyCredential = false,
  submitLabel = "Add draft version",
}: {
  starterConfig: AuthProfileConfigInput | null;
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
        <PendingAction>{submitLabel}</PendingAction>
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
  scopes,
  profileArchived,
  onEdit,
}: {
  version: AuthProfileVersion;
  scopes: Scope[];
  profileArchived: boolean;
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
            <Button size="sm" variant="outline" onClick={onEdit}>
              <Pencil className="size-4" />
              Edit
            </Button>
          ) : null}
          {version.status === "DRAFT" && !profileArchived ? (
            <PendingAction size="sm">
              <ShieldCheck className="size-4" />
              Publish
            </PendingAction>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={scopeId} onValueChange={setScopeId}>
          <SelectTrigger aria-label="Scope of the test" className="h-8 w-48 text-xs">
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
        <PendingAction size="sm" variant="outline">
          <ShieldQuestion className="size-4" />
          Test Authentication
        </PendingAction>
      </div>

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
