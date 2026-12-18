"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  ShieldQuestion,
} from "lucide-react";

import { ApiError } from "@/lib/api/client";
import { authProfilesApi } from "@/lib/api/endpoints";
import type {
  AuthProfile,
  AuthProfileLiveVerifyResult,
  AuthProfileVersion,
} from "@/lib/api/types";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export type AuthScanMode = "ANONYMOUS" | "PROFILE";

export interface AuthScanSelection {
  mode: AuthScanMode;
  profileId: string;
  versionId: string;
  proof: AuthProfileLiveVerifyResult | null;
  error: string | null;
}

export const EMPTY_AUTH_SELECTION: AuthScanSelection = {
  mode: "ANONYMOUS",
  profileId: "",
  versionId: "",
  proof: null,
  error: null,
};

export interface AuthProfileOption {
  profile: AuthProfile;
  version: AuthProfileVersion;
}

export function publishedAuthOptions(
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
  title = "Authentication",
  targetId,
  scopeId,
  profiles,
  selection,
  onChange,
  loading,
  disabled,
  className,
}: {
  title?: string;
  targetId: string;
  scopeId: string;
  profiles: AuthProfile[];
  selection: AuthScanSelection;
  onChange: (selection: AuthScanSelection) => void;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
}) {
  const [testing, setTesting] = React.useState(false);
  const options = React.useMemo(() => publishedAuthOptions(profiles), [profiles]);
  const verified = isAuthSelectionVerified(selection);
  const selected = selectedAuthOption(profiles, selection);
  const canTest =
    selection.mode === "PROFILE" &&
    Boolean(targetId && scopeId && selection.versionId) &&
    !disabled;
  const proofScopeKey = `${targetId}:${scopeId}:${selection.versionId}`;
  const lastProofScopeKey = React.useRef(proofScopeKey);

  React.useEffect(() => {
    if (lastProofScopeKey.current === proofScopeKey) return;
    lastProofScopeKey.current = proofScopeKey;
    if (selection.mode === "PROFILE" && selection.proof) {
      onChange({ ...selection, proof: null, error: null });
    }
  }, [onChange, proofScopeKey, selection]);

  function resetToAnonymous() {
    onChange(EMPTY_AUTH_SELECTION);
  }

  function chooseProfile(versionId: string) {
    const option = options.find((item) => item.version.id === versionId);
    onChange({
      mode: "PROFILE",
      profileId: option?.profile.id ?? "",
      versionId,
      proof: null,
      error: null,
    });
  }

  async function testAuthentication() {
    if (!canTest) return;
    setTesting(true);
    try {
      const { data } = await authProfilesApi.liveVerify(selection.versionId, {
        targetId,
        scopeId,
      });
      onChange({
        ...selection,
        proof: data,
        error: data.proven ? null : data.failureMessage ?? "Not proven.",
      });
    } catch (error) {
      onChange({
        ...selection,
        proof: null,
        error:
          error instanceof ApiError
            ? error.message
            : "Authentication test failed.",
      });
    } finally {
      setTesting(false);
    }
  }

  return (
    <Card className={cn("border-muted bg-background/70", className)}>
      <CardHeader className="space-y-2 pb-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm">
              <ShieldQuestion className="size-4" />
              {title}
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
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1fr)]">
              <div className="space-y-1.5">
                <Label>Mode</Label>
                <Select
                  value={selection.mode}
                  onValueChange={(value) => {
                    if (value === "ANONYMOUS") resetToAnonymous();
                    else {
                      const first = options[0];
                      onChange({
                        mode: "PROFILE",
                        profileId: first?.profile.id ?? "",
                        versionId: first?.version.id ?? "",
                        proof: null,
                        error: null,
                      });
                    }
                  }}
                  disabled={disabled}
                >
                  <SelectTrigger>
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
                    disabled ||
                    selection.mode !== "PROFILE" ||
                    options.length === 0
                  }
                >
                  <SelectTrigger>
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
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!canTest || testing}
                      onClick={() => void testAuthentication()}
                    >
                      {testing ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <ShieldCheck className="size-4" />
                      )}
                      Test Authentication
                    </Button>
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
            ) : selection.mode === "PROFILE" && selection.error ? (
              <Alert className="border-destructive/40">
                <AlertCircle className="size-4" />
                <AlertTitle>Authentication test failed</AlertTitle>
                <AlertDescription>{selection.error}</AlertDescription>
              </Alert>
            ) : null}
          </>
        )}
      </CardContent>
    </Card>
  );
}
