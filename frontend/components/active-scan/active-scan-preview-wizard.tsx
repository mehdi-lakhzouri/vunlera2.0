"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  LockKeyhole,
  Play,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
} from "lucide-react";
import { toast } from "sonner";

import { ApiError } from "@/lib/api/client";
import {
  activeScanApprovalsApi,
  activeScanGuardrailsApi,
  activeScanImportsApi,
  activeScanLaunchIntentsApi,
  activeScanPoliciesApi,
} from "@/lib/api/endpoints";
import type {
  ActiveScanApproval,
  ActiveScanAlertThreshold,
  ActiveScanAttackStrength,
  ActiveScanDiscoverySource,
  ActiveScanGuardrail,
  ActiveScanGuardrailVersion,
  ActiveScanLaunchIntent,
  ImportOpenApiResult,
  ActiveScanPolicy,
  ActiveScanPolicyVersion,
  AuthProfile,
  Scope,
  Target,
} from "@/lib/api/types";
import {
  AuthScanSelector,
  EMPTY_AUTH_SELECTION,
  isAuthSelectionVerified,
  selectedAuthOption,
  type AuthScanSelection,
} from "@/components/scans/auth-scan-selector";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { Textarea } from "@/components/ui/textarea";
import {
  buildLaunchIntentPayload,
  intentExecutionReadiness,
  OPENAPI_FRONTEND_MAX_BYTES,
  parseOpenApiJson,
} from "@/lib/active-scan/openapi-import";
import { OpenApiImportPanel } from "./openapi-import-panel";
import { ActiveScanCandidatePreview } from "./active-scan-candidate-preview";

type NumericOverrides = {
  candidateCap: number;
  scanDurationMinutes: number;
  ruleDurationMinutes: number;
  maxAlertsPerRule: number;
  maxResultsToList: number;
  maxHosts: number;
  threadsPerHost: number;
  requestsPerSecond: number;
};

/** Environments where POST/body executes directly (no approval, no flag) — D1/D5. */
const DIRECT_BODY_EXECUTION_ENVIRONMENTS = new Set(["LOCAL", "LAB", "DEV"]);

export function ActiveScanPreviewPanel({
  target,
  activeScopes,
  authProfiles,
  authLoading,
  initialScopeId,
  canCreate,
}: {
  target: Target;
  activeScopes: Scope[];
  authProfiles: AuthProfile[];
  authLoading: boolean;
  initialScopeId?: string;
  canCreate: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [previewBusy, setPreviewBusy] = React.useState(false);
  const [approvalBusy, setApprovalBusy] = React.useState(false);
  const [refreshBusy, setRefreshBusy] = React.useState(false);
  const [executionBusy, setExecutionBusy] = React.useState(false);
  const [policies, setPolicies] = React.useState<ActiveScanPolicy[]>([]);
  const [policyId, setPolicyId] = React.useState("");
  const [policyVersion, setPolicyVersion] =
    React.useState<ActiveScanPolicyVersion | null>(null);
  const [guardrails, setGuardrails] = React.useState<ActiveScanGuardrail[]>([]);
  const [guardrailId, setGuardrailId] = React.useState("");
  const [discoverySources, setDiscoverySources] = React.useState<
    ActiveScanDiscoverySource[]
  >([]);
  const [discoverySourceId, setDiscoverySourceId] = React.useState("");
  const [discoveryLoading, setDiscoveryLoading] = React.useState(false);
  const [scopeId, setScopeId] = React.useState(initialScopeId ?? "");
  const [candidateMode, setCandidateMode] = React.useState<"URL" | "REQUEST">(
    "URL",
  );
  const [openApiText, setOpenApiText] = React.useState("");
  const [importResult, setImportResult] =
    React.useState<ImportOpenApiResult | null>(null);
  const [importBusy, setImportBusy] = React.useState(false);
  const [strength, setStrength] =
    React.useState<ActiveScanAttackStrength>("LOW");
  const [threshold, setThreshold] =
    React.useState<ActiveScanAlertThreshold>("MEDIUM");
  const [limits, setLimits] = React.useState<NumericOverrides | null>(null);
  const [includePatterns, setIncludePatterns] = React.useState("");
  const [excludePatterns, setExcludePatterns] = React.useState("");
  const [acknowledged, setAcknowledged] = React.useState(false);
  const [intent, setIntent] = React.useState<ActiveScanLaunchIntent | null>(
    null,
  );
  const [justification, setJustification] = React.useState("");
  const [approval, setApproval] = React.useState<ActiveScanApproval | null>(
    null,
  );
  const [authSelection, setAuthSelection] =
    React.useState<AuthScanSelection>(EMPTY_AUTH_SELECTION);

  const visibleGuardrails = guardrails.filter(
    (item) =>
      candidateMode === "URL" ||
      item.latestVersion?.bodyInjectionEnabled === true,
  );
  const selectedGuardrail = visibleGuardrails.find(
    (item) => item.id === guardrailId,
  );
  const guardrailVersion = selectedGuardrail?.latestVersion ?? null;
  const selectedAuth = selectedAuthOption(authProfiles, authSelection);
  const authVerified =
    authSelection.mode === "ANONYMOUS" ||
    isAuthSelectionVerified(authSelection);
  const guardrailAllowsAuth =
    authSelection.mode === "ANONYMOUS" ||
    (guardrailVersion?.authenticationMode === "OPTIONAL_PROFILE" &&
      Boolean(
        selectedAuth &&
          guardrailVersion.allowedAuthMethods.includes(
            selectedAuth.version.authMethod,
          ),
      ));
  const selectedDiscoverySource = discoverySources.find(
    (item) => item.id === discoverySourceId,
  );
  // POST/body posture is environment-driven (D1/D5): LOCAL/LAB/DEV execute
  // directly inside the guardrail with no approval; STAGING/PREPROD/PROD are gated
  // behind an ADMIN approval and the server execution flag.
  const bodyExecutesDirectly = DIRECT_BODY_EXECUTION_ENVIRONMENTS.has(
    target.environment,
  );
  const approvalStatus = intent?.lifecycle.approval?.status ?? approval?.status;
  const canExecuteIntent = Boolean(
    intent &&
    (!intent.riskDecision.approvalRequired || approvalStatus === "APPROVED") &&
    !intent.lifecycle.expired &&
    !intent.lifecycle.consumed &&
    intent.queueDecision.releaseGate?.executable !== false,
  );

  function resetPreview() {
    setIntent(null);
    setApproval(null);
    setJustification("");
  }

  function changeAuthSelection(next: AuthScanSelection) {
    setAuthSelection(next);
    resetPreview();
  }

  function changeCandidateMode(nextMode: "URL" | "REQUEST") {
    setCandidateMode(nextMode);
    const compatible = guardrails.filter(
      (item) =>
        nextMode === "URL" || item.latestVersion?.bodyInjectionEnabled === true,
    );
    const next = compatible.find((item) => item.latestVersion != null) ?? null;
    setGuardrailId(next?.id ?? "");
    applyGuardrail(next?.latestVersion ?? null);
    resetPreview();
  }

  function applyGuardrail(version: ActiveScanGuardrailVersion | null) {
    if (!version) {
      setLimits(null);
      return;
    }
    setStrength(version.defaultAttackStrength);
    setThreshold(version.defaultAlertThreshold);
    setLimits({
      candidateCap: version.candidateCap,
      scanDurationMinutes: version.defaultScanDurationMinutes,
      ruleDurationMinutes: version.defaultRuleDurationMinutes,
      maxAlertsPerRule: version.maxAlertsPerRule,
      maxResultsToList: version.maxResultsToList,
      maxHosts: version.maxHosts,
      threadsPerHost: version.defaultThreadsPerHost,
      requestsPerSecond: version.defaultRequestsPerSecond,
    });
  }

  async function choosePolicy(nextPolicyId: string) {
    setPolicyId(nextPolicyId);
    setPolicyVersion(null);
    setGuardrails([]);
    setGuardrailId("");
    setLimits(null);
    resetPreview();
    const { data: detail } = await activeScanPoliciesApi.detail(nextPolicyId);
    const published = detail.versions.find(
      (version) => version.status === "PUBLISHED",
    );
    if (!published)
      throw new Error("The selected policy has no published version.");
    setPolicyVersion(published);
    const { data: compatible } = await activeScanGuardrailsApi.list({
      status: "ACTIVE",
      policyFamily: detail.familyKey,
      environment: target.environment,
    });
    setGuardrails(compatible);
    const first = compatible.find(
      (item) =>
        item.latestVersion != null &&
        (candidateMode === "URL" || item.latestVersion.bodyInjectionEnabled),
    );
    setGuardrailId(first?.id ?? "");
    applyGuardrail(first?.latestVersion ?? null);
    return Boolean(first);
  }

  async function loadDiscoverySources(nextScopeId: string) {
    setDiscoveryLoading(true);
    setDiscoverySources([]);
    setDiscoverySourceId("");
    resetPreview();
    try {
      const { data } = await activeScanLaunchIntentsApi.discoverySources({
        targetId: target.id,
        scopeId: nextScopeId,
      });
      setDiscoverySources(data);
      setDiscoverySourceId(data[0]?.id ?? "");
    } catch (error) {
      toast.error(
        messageOf(error, "Could not load passive discovery evidence."),
      );
    } finally {
      setDiscoveryLoading(false);
    }
  }

  async function openWizard() {
    setOpen(true);
    const discoveryPromise = scopeId
      ? loadDiscoverySources(scopeId)
      : Promise.resolve();
    if (policies.length > 0) {
      await discoveryPromise;
      return;
    }
    setLoading(true);
    try {
      const { data } = await activeScanPoliciesApi.list({ status: "ACTIVE" });
      // A custom policy may have a newer draft while its previous published
      // version remains the launchable one. The catalogue exposes these two
      // concepts separately so work in progress never hides runtime state.
      const published = data.filter(
        (policy) =>
          policy.publishedVersion &&
          policy.publishedVersion.runnableRuleCount > 0,
      );
      setPolicies(published);
      for (const policy of published) {
        if (await choosePolicy(policy.id)) break;
      }
      await discoveryPromise;
    } catch (error) {
      toast.error(messageOf(error, "Could not load Active Scan policies."));
    } finally {
      setLoading(false);
    }
  }

  function changeGuardrail(nextId: string) {
    setGuardrailId(nextId);
    applyGuardrail(
      guardrails.find((item) => item.id === nextId)?.latestVersion ?? null,
    );
    resetPreview();
  }

  async function importOpenApi() {
    if (!scopeId) return;
    setImportBusy(true);
    try {
      const spec = parseOpenApiJson(openApiText);
      const { data } = await activeScanImportsApi.importOpenApi({
        targetId: target.id,
        scopeId,
        spec,
      });
      setImportResult(data);
      resetPreview();
      toast.success(`Imported ${data.imported} request candidate(s).`);
    } catch (error) {
      setImportResult(null);
      toast.error(messageOf(error, "Could not import OpenAPI JSON."));
    } finally {
      setImportBusy(false);
    }
  }

  async function selectOpenApiFile(file: File | undefined) {
    if (!file) return;
    if (file.size > OPENAPI_FRONTEND_MAX_BYTES) {
      setImportResult(null);
      toast.error("OpenAPI JSON must be 750 KiB or smaller.");
      return;
    }
    const text = await file.text();
    try {
      parseOpenApiJson(text);
      setOpenApiText(text);
      setImportResult(null);
      resetPreview();
    } catch (error) {
      toast.error(messageOf(error, "Could not read OpenAPI JSON."));
    }
  }

  async function createPreview() {
    if (
      !policyVersion ||
      !guardrailVersion ||
      !limits ||
      !scopeId ||
      !discoverySourceId ||
      !authVerified ||
      !guardrailAllowsAuth
    )
      return;
    setPreviewBusy(true);
    try {
      const { data } = await activeScanLaunchIntentsApi.create(
        buildLaunchIntentPayload({
          targetId: target.id,
          scopeId,
          policyVersionId: policyVersion.id,
          guardrailVersionId: guardrailVersion.id,
          authProfileVersionId:
            authSelection.mode === "PROFILE" ? authSelection.versionId : undefined,
          candidateMode,
          candidateSourceExecutionId: discoverySourceId,
          includePatterns: linesOf(includePatterns),
          excludePatterns: linesOf(excludePatterns),
          overrides: {
            attackStrength: strength,
            alertThreshold: threshold,
            ...limits,
          },
        }),
      );
      setIntent(data);
      setApproval(null);
      toast.success("Immutable Active Scan preview created.");
    } catch (error) {
      toast.error(messageOf(error, "Could not validate the launch preview."));
    } finally {
      setPreviewBusy(false);
    }
  }

  async function requestApproval() {
    if (!intent || justification.trim().length === 0) return;
    setApprovalBusy(true);
    try {
      const { data } = await activeScanApprovalsApi.create({
        launchIntentId: intent.id,
        justification: justification.trim(),
      });
      setApproval(data);
      setIntent((current) =>
        current
          ? {
              ...current,
              lifecycle: {
                ...current.lifecycle,
                approval: {
                  id: data.id,
                  status: data.status,
                  expiresAt: data.expiresAt,
                },
              },
            }
          : current,
      );
      toast.success("Intent-bound approval requested.");
    } catch (error) {
      toast.error(messageOf(error, "Could not request approval."));
    } finally {
      setApprovalBusy(false);
    }
  }

  async function refreshIntent(notify = true) {
    if (!intent) return;
    setRefreshBusy(true);
    try {
      const { data } = await activeScanLaunchIntentsApi.detail(intent.id);
      setIntent(data);
      if (notify) toast.success("Approval and intent status refreshed.");
    } catch (error) {
      toast.error(messageOf(error, "Could not refresh the launch intent."));
    } finally {
      setRefreshBusy(false);
    }
  }

  async function executeIntent() {
    if (!intent) return;
    const approvalId = intent.riskDecision.approvalRequired
      ? (intent.lifecycle.approval?.id ?? approval?.id)
      : undefined;
    setExecutionBusy(true);
    try {
      const { data } = await activeScanLaunchIntentsApi.execute(intent.id, {
        approvalId,
      });
      toast.success("Runtime capability gate passed; Active Scan queued.");
      setOpen(false);
      router.push(`/scans/${data.id}`);
    } catch (error) {
      toast.error(
        messageOf(error, "Active Scan could not pass the runtime gate."),
      );
      await refreshIntent(false);
    } finally {
      setExecutionBusy(false);
    }
  }

  return (
    <>
      <Card className="border-red-500/20 bg-card/80">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldAlert className="size-4 text-red-600" />
                Active Scan launch preview
              </CardTitle>
              <CardDescription>
                Bind a published policy, guardrail and frozen discovery set
                before the one-time runtime-gated launch.
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className="w-fit border-amber-500/30 text-amber-600"
            >
              Runtime gated
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-muted-foreground">
            {activeScopes.length} active scope(s) · immutable preview · one-time
            approval
          </div>
          <Button
            variant="outline"
            disabled={!canCreate || activeScopes.length === 0}
            onClick={() => void openWizard()}
          >
            <SlidersHorizontal className="size-4" /> Build preview
          </Button>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-3xl lg:max-w-5xl">
          <DialogHeader className="border-b bg-gradient-to-br from-primary/10 via-background to-background p-6 pr-14 text-left">
            <div className="flex items-start gap-4">
              <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
                <ShieldAlert className="size-7" />
              </span>
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-xl leading-tight">
                  Build Active Scan preview
                </DialogTitle>
                <DialogDescription className="mt-1 break-all font-mono text-xs leading-relaxed">
                  {target.name} · {target.zapTargetUrl ?? target.publicBaseUrl}
                </DialogDescription>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="text-xs capitalize">
                    {target.environment.toLowerCase()}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="border-amber-500/30 bg-amber-500/10 text-xs text-amber-700 dark:text-amber-300"
                  >
                    Runtime gated
                  </Badge>
                  <Badge variant="secondary" className="text-xs">
                    {activeScopes.length} active scope(s)
                  </Badge>
                </div>
              </div>
            </div>
          </DialogHeader>

          <div className="min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain bg-muted/10">
            <div className="space-y-5 p-6">
              <WizardSteps intent={intent} approval={approval} />
              {loading ? (
                <div className="flex items-center gap-2 py-10 text-sm text-muted-foreground">
                  <Loader2 className="size-4 animate-spin" /> Loading catalogue…
                </div>
              ) : (
                <>
                  <Card className="border-foreground/10 bg-card/95 shadow-sm">
                    <CardHeader>
                      <CardTitle>Versioned inputs</CardTitle>
                      <CardDescription>
                        Bind the active scope, published policy and safety
                        guardrail.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))]">
                        <Field label="Active scope">
                          <Select
                            value={scopeId}
                            onValueChange={(value) => {
                              setScopeId(value);
                              setImportResult(null);
                              resetPreview();
                              void loadDiscoverySources(value);
                            }}
                          >
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue placeholder="Select scope" />
                            </SelectTrigger>
                            <SelectContent>
                              {activeScopes.map((scope) => (
                                <SelectItem key={scope.id} value={scope.id}>
                                  {scope.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Candidate mode">
                          <Select
                            value={candidateMode}
                            onValueChange={(value) =>
                              changeCandidateMode(value as "URL" | "REQUEST")
                            }
                          >
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="URL">
                                URL snapshot · GET
                              </SelectItem>
                              <SelectItem value="REQUEST">
                                Request snapshot · OpenAPI
                              </SelectItem>
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Passive discovery evidence">
                          <Select
                            value={discoverySourceId}
                            onValueChange={(value) => {
                              setDiscoverySourceId(value);
                              resetPreview();
                            }}
                            disabled={
                              discoveryLoading || discoverySources.length === 0
                            }
                          >
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue
                                placeholder={
                                  discoveryLoading
                                    ? "Loading passive scans…"
                                    : "No qualifying passive scan"
                                }
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {discoverySources.map((source) => (
                                <SelectItem key={source.id} value={source.id}>
                                  {source.id} · {source.inScopeUrlCount} URLs
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          {selectedDiscoverySource ? (
                            <p className="text-xs leading-relaxed text-muted-foreground">
                              Completed{" "}
                              {new Date(
                                selectedDiscoverySource.finishedAt,
                              ).toLocaleString()}
                            </p>
                          ) : null}
                        </Field>
                        <Field label="Published policy">
                          <Select
                            value={policyId}
                            onValueChange={(value) => void choosePolicy(value)}
                          >
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue placeholder="Select policy" />
                            </SelectTrigger>
                            <SelectContent>
                              {policies.map((policy) => (
                                <SelectItem key={policy.id} value={policy.id}>
                                  {policy.displayName}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Compatible guardrail">
                          <Select
                            value={guardrailId}
                            onValueChange={changeGuardrail}
                            disabled={guardrails.length === 0}
                          >
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue placeholder="No compatible guardrail" />
                            </SelectTrigger>
                            <SelectContent>
                              {visibleGuardrails.map((guardrail) => (
                                <SelectItem
                                  key={guardrail.id}
                                  value={guardrail.id}
                                >
                                  {guardrail.name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Attack-strength ceiling">
                          <Select
                            value={strength}
                            onValueChange={(value) => {
                              setStrength(value as ActiveScanAttackStrength);
                              resetPreview();
                            }}
                          >
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {strengthOptions(
                                guardrailVersion?.maxAttackStrength,
                              ).map((value) => (
                                <SelectItem key={value} value={value}>
                                  {value}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </Field>
                        <Field label="Alert threshold floor">
                          <Select
                            value={threshold}
                            onValueChange={(value) => {
                              setThreshold(value as ActiveScanAlertThreshold);
                              resetPreview();
                            }}
                          >
                            <SelectTrigger className="w-full min-w-0">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {(["LOW", "MEDIUM", "HIGH"] as const).map(
                                (value) => (
                                  <SelectItem key={value} value={value}>
                                    {value}
                                  </SelectItem>
                                ),
                              )}
                            </SelectContent>
                          </Select>
                        </Field>
                      </div>
                      {candidateMode === "REQUEST" ? (
                        <OpenApiImportPanel
                          text={openApiText}
                          result={importResult}
                          busy={importBusy}
                          scopeSelected={Boolean(scopeId)}
                          onTextChange={(value) => {
                            setOpenApiText(value);
                            setImportResult(null);
                            resetPreview();
                          }}
                          onFileSelect={(file) => void selectOpenApiFile(file)}
                          onImport={() => void importOpenApi()}
                        />
                      ) : null}
                      {!discoveryLoading && discoverySources.length === 0 ? (
                        <div className="flex items-start gap-3 rounded-2xl border border-red-500/30 bg-red-500/5 p-4 text-sm">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-red-600" />
                          <div>
                            <p className="font-medium text-red-700 dark:text-red-300">
                              Passive discovery required
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                              Run a Passive Safe Scan to completion for this
                              exact active scope. It must persist at least one
                              in-scope URL; enable Browser Discovery for SPA
                              targets such as Juice Shop.
                            </p>
                          </div>
                        </div>
                      ) : null}
                      {policyId && visibleGuardrails.length === 0 ? (
                        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                          <div>
                            <p className="font-medium text-amber-700 dark:text-amber-300">
                              No compatible guardrail
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                              This policy cannot run in the{" "}
                              {target.environment.toLowerCase()} environment
                              until a compatible published guardrail exists.
                            </p>
                          </div>
                        </div>
                      ) : null}
                      {guardrailVersion && limits && (
                        <NumericLimitGrid
                          version={guardrailVersion}
                          values={limits}
                          onChange={(values) => {
                            setLimits(values);
                            resetPreview();
                          }}
                        />
                      )}
                      <AuthScanSelector
                        title="Authentication"
                        targetId={target.id}
                        scopeId={scopeId}
                        profiles={authProfiles}
                        selection={authSelection}
                        onChange={changeAuthSelection}
                        loading={authLoading}
                        disabled={previewBusy || executionBusy}
                      />
                      {authSelection.mode === "PROFILE" &&
                      guardrailVersion &&
                      !guardrailAllowsAuth ? (
                        <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                          <div>
                            <p className="font-medium text-amber-700 dark:text-amber-300">
                              Guardrail blocks this auth method
                            </p>
                            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                              {selectedAuth?.version.authMethod ?? "This"}{" "}
                              authentication is not in the guardrail allowlist:{" "}
                              {guardrailVersion.allowedAuthMethods.join(", ") ||
                                "none"}
                              .
                            </p>
                          </div>
                        </div>
                      ) : null}
                      <div className="rounded-2xl border bg-muted/20 p-4 text-xs">
                        <div className="flex items-center gap-2 font-medium">
                          <LockKeyhole className="size-3.5" /> Frozen discovery
                          source
                        </div>
                        <p className="mt-1 text-muted-foreground">
                          {selectedDiscoverySource
                            ? `${selectedDiscoverySource.id} · ${selectedDiscoverySource.inScopeUrlCount} in-scope URL(s). `
                            : "No qualifying passive source selected. "}
                          {candidateMode === "REQUEST"
                            ? `OpenAPI request templates · GET/POST JSON/form · QUERY/PATH/POST_DATA/JSON. ${
                                bodyExecutesDirectly
                                  ? "POST/body executes directly inside the guardrail in this environment."
                                  : "POST/body execution is gated in this environment (ADMIN approval + execution flag)."
                              }`
                            : "GET · QUERY / PATH · no request bodies."}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Badge variant="outline">
                            Methods: {candidateMode === "REQUEST" ? "GET, POST" : "GET"}
                          </Badge>
                          <Badge variant="outline">
                            Vectors: {candidateMode === "REQUEST" ? "QUERY, PATH, POST_DATA, JSON" : "QUERY, PATH"}
                          </Badge>
                          {candidateMode === "REQUEST" ? (
                            <Badge variant="outline">
                              Max body: {guardrailVersion?.maxBodyBytes ?? 0} bytes
                            </Badge>
                          ) : null}
                          <Badge variant="outline">
                            Anti-CSRF: {guardrailVersion?.csrfStrategy ?? "—"}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={
                              authSelection.mode === "PROFILE" && authVerified
                                ? "border-green-500/30 bg-green-500/10 text-green-600"
                                : undefined
                            }
                          >
                            Authentication:{" "}
                            {authSelection.mode === "PROFILE" && authVerified
                              ? selectedAuth?.profile.name
                              : "NONE"}
                          </Badge>
                        </div>
                      </div>
                      {candidateMode === "REQUEST" ? (
                        bodyExecutesDirectly ? (
                          <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm">
                            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
                            <div>
                              <p className="font-medium text-emerald-700 dark:text-emerald-300">
                                Direct execute — {target.environment} runs
                                POST/body inside the guardrail
                              </p>
                              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                POST/body executes immediately in this
                                environment, enforced by the selected guardrail
                                (rate cap, input vectors, and limits). No ADMIN
                                approval is required.
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-start gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                            <ShieldAlert className="mt-0.5 size-4 shrink-0 text-amber-600" />
                            <div>
                              <p className="font-medium text-amber-700 dark:text-amber-300">
                                Approval required — POST/body is gated in{" "}
                                {target.environment}
                              </p>
                              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                POST/body execution in this environment requires
                                an intent-bound ADMIN approval and the server
                                execution flag before it can run.
                              </p>
                            </div>
                          </div>
                        )
                      ) : null}
                      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr))]">
                        <Field label="Include regexes (one per line)">
                          <Textarea
                            className="min-h-24 w-full min-w-0 resize-y"
                            value={includePatterns}
                            onChange={(event) => {
                              setIncludePatterns(event.target.value);
                              resetPreview();
                            }}
                          />
                        </Field>
                        <Field label="Exclude regexes (one per line)">
                          <Textarea
                            className="min-h-24 w-full min-w-0 resize-y"
                            value={excludePatterns}
                            onChange={(event) => {
                              setExcludePatterns(event.target.value);
                              resetPreview();
                            }}
                          />
                        </Field>
                      </div>
                      <label className="flex items-start gap-3 rounded-2xl border bg-background p-4 text-sm leading-relaxed transition-colors hover:bg-muted/20">
                        <Checkbox
                          checked={acknowledged}
                          onCheckedChange={(value) =>
                            setAcknowledged(value === true)
                          }
                        />
                        <span>
                          I understand that Active Scan produces attack traffic.
                          This acknowledgement is stored in the immutable
                          intent.
                        </span>
                      </label>
                    </CardContent>
                  </Card>

                  {intent && (
                    <IntentEvidence
                      intent={intent}
                      approval={approval}
                      justification={justification}
                      onJustificationChange={setJustification}
                      onRequestApproval={() => void requestApproval()}
                      approvalBusy={approvalBusy}
                      refreshBusy={refreshBusy}
                      onRefresh={() => void refreshIntent()}
                    />
                  )}
                </>
              )}
            </div>
          </div>

          <DialogFooter className="relative z-10 shrink-0 border-t bg-background/95 p-4 shadow-[0_-8px_30px_rgba(0,0,0,0.04)] backdrop-blur sm:justify-stretch">
            <div className="flex w-full flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                className="flex-1"
                disabled={previewBusy || executionBusy}
                onClick={() => setOpen(false)}
              >
                Close
              </Button>
              {!intent ? (
                <Button
                  className="flex-1"
                  disabled={
                    !acknowledged ||
                    !policyVersion ||
                    !guardrailVersion ||
                    !limits ||
                    !scopeId ||
                    !discoverySourceId ||
                    (candidateMode === "REQUEST" && !importResult) ||
                    !authVerified ||
                    !guardrailAllowsAuth ||
                    discoveryLoading ||
                    previewBusy
                  }
                  onClick={() => void createPreview()}
                >
                  {previewBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <FileCheck2 className="size-4" />
                  )}
                  Validate and freeze
                </Button>
              ) : (
                <Button
                  className="flex-1"
                  disabled={!canExecuteIntent || executionBusy}
                  onClick={() => void executeIntent()}
                >
                  {executionBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Play className="size-4" />
                  )}
                  {intent.riskDecision.approvalRequired && !canExecuteIntent
                    ? "Waiting for approval"
                    : intent.queueDecision.releaseGate?.executable === false
                      ? "POST/body execution is preview-only"
                      : "Run gate and queue"}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function NumericLimitGrid({
  version,
  values,
  onChange,
}: {
  version: ActiveScanGuardrailVersion;
  values: NumericOverrides;
  onChange: (values: NumericOverrides) => void;
}) {
  const definitions: Array<{
    key: keyof NumericOverrides;
    label: string;
    max: number;
  }> = [
    { key: "candidateCap", label: "Candidate cap", max: version.candidateCap },
    {
      key: "scanDurationMinutes",
      label: "Scan minutes",
      max: version.maxScanDurationMinutes,
    },
    {
      key: "ruleDurationMinutes",
      label: "Rule minutes",
      max: version.maxRuleDurationMinutes,
    },
    {
      key: "maxAlertsPerRule",
      label: "Alerts / rule",
      max: version.maxAlertsPerRule,
    },
    {
      key: "maxResultsToList",
      label: "Results retained",
      max: version.maxResultsToList,
    },
    {
      key: "maxHosts",
      label: "Concurrent hosts",
      max: version.maxHosts,
    },
    {
      key: "threadsPerHost",
      label: "Threads / host",
      max: version.maxThreadsPerHost,
    },
    {
      key: "requestsPerSecond",
      label: "Requests / second",
      max: version.maxRequestsPerSecond,
    },
  ];
  return (
    <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
      {definitions.map((definition) => (
        <Field
          key={definition.key}
          label={`${definition.label} (max ${definition.max})`}
        >
          <Input
            className="w-full min-w-0"
            type="number"
            min={1}
            max={definition.max}
            value={values[definition.key]}
            onChange={(event) =>
              onChange({
                ...values,
                [definition.key]: Math.max(1, Number(event.target.value) || 1),
              })
            }
          />
        </Field>
      ))}
    </div>
  );
}

function IntentEvidence({
  intent,
  approval,
  justification,
  onJustificationChange,
  onRequestApproval,
  approvalBusy,
  refreshBusy,
  onRefresh,
}: {
  intent: ActiveScanLaunchIntent;
  approval: ActiveScanApproval | null;
  justification: string;
  onJustificationChange: (value: string) => void;
  onRequestApproval: () => void;
  approvalBusy: boolean;
  refreshBusy: boolean;
  onRefresh: () => void;
}) {
  const approvalStatus =
    intent.lifecycle.approval?.status ?? approval?.status ?? null;
  const approvalId = intent.lifecycle.approval?.id ?? approval?.id ?? null;
  const approvalReady =
    !intent.riskDecision.approvalRequired || approvalStatus === "APPROVED";
  const readiness = intentExecutionReadiness(intent);
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>Immutable evidence</CardTitle>
            <CardDescription>
              Frozen policy, guardrail, candidates, hashes and risk decision.
            </CardDescription>
          </div>
          <Badge
            variant="outline"
            className="border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-300"
          >
            Validated
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-2 text-xs [grid-template-columns:repeat(auto-fit,minmax(min(100%,11rem),1fr))]">
          <Evidence label="Intent" value={intent.id} />
          <Evidence
            label="Policy"
            value={`${intent.policy.displayName} v${intent.policy.version}`}
          />
          <Evidence
            label="Guardrail"
            value={`${intent.guardrail.code} r${intent.guardrail.revision}`}
          />
          <Evidence
            label="Authentication"
            value={
              intent.authentication.mode === "PROFILE"
                ? `${intent.authentication.profileName ?? "Profile"} · ${
                    intent.authentication.authMethod ?? "method"
                  }`
                : "Anonymous"
            }
          />
          <Evidence
            label="Candidates"
            value={String(intent.candidates.count)}
          />
          <Evidence
            label="Risk"
            value={`${intent.riskDecision.level} · ${intent.riskDecision.score}/100`}
          />
          <Evidence
            label="Expires"
            value={new Date(intent.lifecycle.expiresAt).toLocaleTimeString()}
          />
        </div>
        <div className="rounded-lg border bg-muted/20 p-3 font-mono text-[11px]">
          <div>intent {intent.integrity.intentHash}</div>
          <div>candidates {intent.integrity.candidateHash}</div>
          <div>config {intent.integrity.configHash}</div>
        </div>
        <div className="rounded-xl border bg-muted/20 p-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">
              Guardrail auth: {intent.guardrail.authenticationMode}
            </Badge>
            <Badge variant="outline">
              Allowed methods:{" "}
              {intent.guardrail.allowedAuthMethods.length
                ? intent.guardrail.allowedAuthMethods.join(", ")
                : "none"}
            </Badge>
            <Badge
              variant="outline"
              className={
                intent.authentication.mode === "PROFILE"
                  ? "border-green-500/30 bg-green-500/10 text-green-600"
                  : "bg-muted text-muted-foreground"
              }
            >
              {intent.authentication.mode === "PROFILE"
                ? "PROFILE ATTACHED"
                : "ANONYMOUS"}
            </Badge>
          </div>
          {intent.authentication.mode === "PROFILE" ? (
            <p className="mt-2 text-muted-foreground">
              {intent.authentication.profileName} r
              {intent.authentication.revision} was frozen into this intent and
              will be copied to the scan execution at launch.
            </p>
          ) : null}
        </div>
        <ActiveScanCandidatePreview intent={intent} />
        <div className="space-y-2">
          {intent.riskDecision.reasons.map((reason) => (
            <div
              key={reason.code}
              className="flex gap-2 rounded-lg border p-2 text-xs"
            >
              <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
              <span>
                <strong>{reason.code}</strong> — {reason.message}
              </span>
            </div>
          ))}
        </div>
        <Separator />
        <div
          className={`rounded-xl border p-3 text-sm ${
            readiness.ready
              ? "border-green-500/30 bg-green-500/5"
              : "border-amber-500/30 bg-amber-500/5"
          }`}
        >
          <p className="font-medium">
            Release gate: {readiness.ready ? "ready" : "blocked"}
          </p>
          {readiness.blockers.map((blocker) => (
            <p key={blocker} className="mt-1 text-xs text-muted-foreground">
              {blocker}
            </p>
          ))}
          {intent.queueDecision.blockers
            .filter((item) => item.code === "ACTIVE_SCAN_RUNTIME_GATE_REQUIRED")
            .map((item) => (
              <p key={item.code} className="mt-1 text-xs text-muted-foreground">
                Runtime check: {item.message}
              </p>
            ))}
        </div>
        <h3 className="text-sm font-semibold">3. Approval and execution</h3>
        {intent.riskDecision.approvalRequired ? (
          approvalStatus ? (
            <div
              className={`rounded-lg border p-3 text-sm ${approvalStatus === "APPROVED" ? "border-green-500/30 bg-green-500/5" : "border-amber-500/30 bg-amber-500/5"}`}
            >
              <div
                className={`flex items-center gap-2 font-medium ${approvalStatus === "APPROVED" ? "text-green-600" : "text-amber-600"}`}
              >
                {approvalStatus === "APPROVED" ? (
                  <CheckCircle2 className="size-4" />
                ) : (
                  <AlertTriangle className="size-4" />
                )}
                Approval {approvalStatus}
              </div>
              <p className="mt-1 font-mono text-xs">{approvalId}</p>
              {approvalStatus === "PENDING" && (
                <Button
                  className="mt-3"
                  variant="outline"
                  disabled={refreshBusy}
                  onClick={onRefresh}
                >
                  {refreshBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <RefreshCw className="size-4" />
                  )}
                  Refresh decision
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2 rounded-lg border border-amber-500/30 p-3">
              <Label htmlFor="active-approval-justification">
                Approval justification
              </Label>
              <Textarea
                id="active-approval-justification"
                value={justification}
                onChange={(event) => onJustificationChange(event.target.value)}
                placeholder="Change ticket, maintenance window, authorization…"
              />
              <Button
                disabled={justification.trim().length === 0 || approvalBusy}
                onClick={onRequestApproval}
              >
                {approvalBusy && <Loader2 className="size-4 animate-spin" />}
                Request intent-bound approval
              </Button>
            </div>
          )
        ) : (
          <div className="rounded-lg border border-green-500/30 bg-green-500/5 p-3 text-sm text-green-700 dark:text-green-500">
            No administrator approval is required by this risk decision.
          </div>
        )}
        <p className="text-center text-xs text-muted-foreground">
          The server revalidates ZAP capabilities and rule inventory before
          atomically consuming this intent and creating exactly one queued
          execution.
        </p>
        {!approvalReady ? (
          <p className="text-center text-xs font-medium text-amber-700 dark:text-amber-300">
            Execution remains locked until the intent-bound approval is
            approved.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

function WizardSteps({
  intent,
  approval,
}: {
  intent: ActiveScanLaunchIntent | null;
  approval: ActiveScanApproval | null;
}) {
  const steps = [
    {
      number: 1,
      label: "Scope",
      description: "Passive source",
      complete: Boolean(intent),
      active: !intent,
    },
    {
      number: 2,
      label: "Mode",
      description: "URL or request",
      complete: Boolean(intent),
      active: !intent,
    },
    {
      number: 3,
      label: "Import",
      description: "JSON candidates",
      complete: Boolean(intent),
      active: !intent,
    },
    {
      number: 4,
      label: "Policy",
      description: "Guardrail",
      complete: Boolean(intent),
      active: !intent,
    },
    {
      number: 5,
      label: "Auth",
      description: "Proof",
      complete: Boolean(intent),
      active: !intent,
    },
    {
      number: 6,
      label: "Limits",
      description: "Filters & consent",
      complete: Boolean(intent),
      active: !intent,
    },
    {
      number: 7,
      label: "Preview",
      description: "Frozen evidence",
      complete: Boolean(intent),
      active: Boolean(intent && !approval),
    },
    {
      number: 8,
      label: "Approval",
      description: "Authorize",
      complete: Boolean(approval),
      active: Boolean(intent && approval),
    },
    {
      number: 9,
      label: "Execution",
      description: "Release gate",
      complete: Boolean(intent?.lifecycle.consumed),
      active: Boolean(intent && approval),
    },
  ];

  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((step) => (
        <div
          key={step.number}
          className={`flex items-center gap-3 rounded-2xl border p-3 transition-colors ${
            step.active
              ? "border-primary/30 bg-primary/5"
              : step.complete
                ? "border-green-500/30 bg-green-500/5"
                : "bg-card"
          }`}
        >
          <span
            className={`flex size-8 shrink-0 items-center justify-center rounded-xl text-xs font-semibold ${
              step.complete
                ? "bg-green-600 text-white"
                : step.active
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
            }`}
          >
            {step.complete ? <CheckCircle2 className="size-4" /> : step.number}
          </span>
          <span className="min-w-0 text-left">
            <span className="block text-sm font-medium">{step.label}</span>
            <span className="block truncate text-[11px] text-muted-foreground">
              {step.description}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label>{label}</Label>
      {children}
    </div>
  );
}

function Evidence({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border bg-background p-2.5">
      <div className="text-muted-foreground">{label}</div>
      <div className="truncate font-medium" title={value}>
        {value}
      </div>
    </div>
  );
}

function linesOf(value: string) {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function strengthOptions(
  maximum: ActiveScanAttackStrength | undefined,
): ActiveScanAttackStrength[] {
  const values: ActiveScanAttackStrength[] = ["LOW", "MEDIUM", "HIGH"];
  const index = maximum ? values.indexOf(maximum) : 0;
  return values.slice(0, index + 1);
}

function messageOf(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}
