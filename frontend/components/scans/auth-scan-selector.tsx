"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";

import { authProof } from "@/lib/sample-data";
import type {
  AuthProfile,
  AuthProfileLiveVerifyResult,
  AuthProfileVersion,
} from "@/lib/scanning/types";
import { PendingAction } from "@/components/scanning/pending-action";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export interface AuthScanSelection {
  mode: "ANONYMOUS" | "PROFILE";
  profileId: string;
  versionId: string;
  proof: AuthProfileLiveVerifyResult | null;
}

export const EMPTY_AUTH_SELECTION: AuthScanSelection = {
  mode: "ANONYMOUS",
  profileId: "",
  versionId: "",
  proof: null,
};

interface AuthProfileOption {
  profile: AuthProfile;
  version: AuthProfileVersion;
}

function publishedAuthOptions(
  profiles: AuthProfile[],
): AuthProfileOption[] {
  return profiles
    .filter((profile) => profile.status === "ACTIVE")
    .map((profile) => {
      const version = [...profile.versions]
        .filter((item) => item.status === "PUBLISHED")
        .sort((a, b) => b.revision - a.revision)[0];
      return version ? { profile, version } : null;
    })
    .filter((item): item is AuthProfileOption => item !== null);
}

export function isAuthSelectionVerified(selection: AuthScanSelection): boolean {
  return (
    selection.mode === "PROFILE" &&
    selection.versionId.length > 0 &&
    selection.proof?.proven === true &&
    selection.proof.profile.versionId === selection.versionId &&
    new Date(selection.proof.expiresAt).getTime() > Date.now()
  );
}

export function selectedAuthOption(
  profiles: AuthProfile[],
  selection: AuthScanSelection,
): AuthProfileOption | null {
  return (
    publishedAuthOptions(profiles).find(
      (option) => option.version.id === selection.versionId,
    ) ?? null
  );
}

export function AuthScanSelector({
  profiles,
  selection,
  onChange,
}: {
  profiles: AuthProfile[];
  selection: AuthScanSelection;
  onChange: (selection: AuthScanSelection) => void;
}) {
  const options = React.useMemo(() => publishedAuthOptions(profiles), [profiles]);
  const verified = isAuthSelectionVerified(selection);
  const selected = selectedAuthOption(profiles, selection);
  function chooseProfile(versionId: string) {
    const option = options.find((item) => item.version.id === versionId);
    onChange({
      mode: "PROFILE",
      profileId: option?.profile.id ?? "",
      versionId,
      proof: authProof(versionId),
    });
  }

  return (
    <Card className="border-muted bg-background/70">
      <CardHeader className="space-y-2 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldQuestion className="size-4" />
              Authentication
            </CardTitle>
          </div>
          <Badge
            variant="outline"
            className={
              selection.mode === "ANONYMOUS"
                ? "bg-muted text-muted-foreground"
                : verified
                  ? "border-green-500/30 bg-green-500/10 text-green-600"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400"
            }
          >
            {selection.mode === "ANONYMOUS"
              ? "ANONYMOUS"
              : verified
                ? "VERIFIED"
                : "TEST REQUIRED"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1fr)]">
          <div className="space-y-1.5">
            <Label>Mode</Label>
            <Select
              value={selection.mode}
              onValueChange={(value) => {
                if (value === "ANONYMOUS") onChange(EMPTY_AUTH_SELECTION);
                else chooseProfile(options[0]?.version.id ?? "");
              }}
            >
              <SelectTrigger aria-label="Mode">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ANONYMOUS">Anonymous scan</SelectItem>
                <SelectItem value="PROFILE" disabled={options.length === 0}>
                  Authenticated profile
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Profile</Label>
            <Select
              value={selection.versionId}
              onValueChange={chooseProfile}
              disabled={
                selection.mode !== "PROFILE" ||
                options.length === 0
              }
            >
              <SelectTrigger aria-label="Profile">
                <SelectValue
                  placeholder={
                    options.length === 0
                      ? "No published auth profile"
                      : "Select profile"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {options.map((option) => (
                  <SelectItem
                    key={option.version.id}
                    value={option.version.id}
                  >
                    {option.profile.name} · r{option.version.revision} ·{" "}
                    {option.version.authMethod}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <span>
                <PendingAction variant="outline" size="sm">
                  <ShieldCheck className="size-4" />
                  Test Authentication
                </PendingAction>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              Runs a temporary ZAP login proof before launch.
            </TooltipContent>
          </Tooltip>
          {selected ? (
            <>
              <Badge variant="outline">{selected.version.authMethod}</Badge>
              <Badge variant="outline">
                {selected.version.sessionManagement}
              </Badge>
            </>
          ) : null}
        </div>

        {selection.mode === "PROFILE" && options.length === 0 ? (
          <Alert>
            <AlertCircle className="size-4" />
            <AlertTitle>No published profile</AlertTitle>
            <AlertDescription>
              Publish an authentication profile for this target before
              launching an authenticated scan.
            </AlertDescription>
          </Alert>
        ) : null}

        {selection.mode === "PROFILE" && selection.proof ? (
          <Alert
            className={
              selection.proof.proven
                ? "border-green-500/30 bg-green-500/5"
                : "border-destructive/40"
            }
          >
            {selection.proof.proven ? (
              <CheckCircle2 className="size-4" />
            ) : (
              <AlertCircle className="size-4" />
            )}
            <AlertTitle>
              {selection.proof.proven
                ? "Authentication proven"
                : "Authentication not proven"}
            </AlertTitle>
            <AlertDescription className="space-y-2">
              <span className="block">
                {selection.proof.proven
                  ? "Backend verification succeeded against the live ZAP daemon."
                  : (selection.proof.failureMessage ??
                    "The backend could not prove the logged-in state.")}
              </span>
              <Separator />
              <span className="grid gap-1 text-xs">
                <span>
                  Profile: {selection.proof.profile.name} r
                  {selection.proof.profile.revision}
                </span>
                <span>
                  Identity:{" "}
                  {selection.proof.identity.zapUserName ??
                    selection.proof.identity.zapUserId ??
                    "not reported"}
                </span>
                <span className="break-all font-mono">
                  URL: {selection.proof.verificationUrl}
                </span>
                <span>
                  Proof expires:{" "}
                  {new Date(selection.proof.expiresAt).toLocaleTimeString()}
                </span>
              </span>
            </AlertDescription>
          </Alert>
        ) : null}
      </CardContent>
    </Card>
  );
}
