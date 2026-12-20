/**
 * Stands in for the scanning API, which does not exist yet. It only reads: the
 * screens keep their write buttons disabled. Delete this folder with it.
 */
import { ApiError } from "@/lib/api/errors";
import type {
  ActiveScanGuardrail,
  ActiveScanPolicyStatus,
  AuthProfileStatus,
  FindingConfidence,
  FindingRisk,
  PaginationMeta,
  ScanExecutionStatus,
  TargetEnvironment,
  ZapFindingStatus,
} from "@/lib/scanning/types";
import {
  APPROVALS,
  comparePolicyVersions,
  DISCOVERY_SOURCES,
  GUARDRAILS,
  LAUNCH_INTENT,
  OPENAPI_IMPORT,
  POLICIES,
} from "./active-scan";
import {
  AI_EXPLANATION,
  AI_STATUS,
  DECISIONS,
  DOCUMENTED_FINDING_ID,
  FINDINGS,
  HTTP_EVIDENCE,
  VERIFICATION_PLAN,
} from "./findings";
import { DISCOVERED_URLS, REPORTS, SCAN_LOGS, SCANS, ZAP_PLANS } from "./scans";
import {
  AUTH_PROFILES,
  AUTH_PROOF,
  PASSIVE_SCANNERS,
  PROJECTS,
  SCAN_PROFILE_CONFIG,
  SCAN_PROFILES,
  SCOPES,
  TARGETS,
  VALIDATION_RUNS,
  ZAP_HEALTH,
} from "./targets";

const reply = async <T>(data: T) => ({ data });

async function one<T>(item: T | undefined, what: string) {
  if (item === undefined)
    throw new ApiError("NOT_FOUND", `${what} not found.`, 404);
  return { data: item };
}

const byId = <T extends { id: string }>(items: T[], id: string, what: string) =>
  one(
    items.find((item) => item.id === id),
    what,
  );

async function paged<T>(
  items: T[],
  { page = 1, limit = 100 }: { page?: number; limit?: number } = {},
): Promise<{ data: T[]; pagination: PaginationMeta }> {
  const totalPages = Math.max(1, Math.ceil(items.length / limit));
  return {
    data: items.slice((page - 1) * limit, page * limit),
    pagination: {
      page,
      limit,
      totalItems: items.length,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}

/** A filter left out accepts everything. */
const accepts = <T>(wanted: T | undefined, value: T) =>
  wanted === undefined || wanted === value;

const contains = (wanted: string | undefined, ...values: string[]) =>
  !wanted ||
  values.some((value) => value.toLowerCase().includes(wanted.toLowerCase()));

export const projectsApi = {
  list: () => reply(PROJECTS),
  detail: (id: string) => byId(PROJECTS, id, "Project"),
};

export const targetsApi = {
  list: (projectId: string) =>
    reply(TARGETS.filter((target) => target.projectId === projectId)),
  detail: (id: string) => byId(TARGETS, id, "Target"),
};

export const zapApi = { health: () => reply(ZAP_HEALTH) };

export const scopesApi = {
  list: (targetId: string) =>
    reply(SCOPES.filter((scope) => scope.targetId === targetId)),
};

/** The last validation of a scope that found something to say. */
export const lastValidationRun = (scopeId: string) =>
  VALIDATION_RUNS.find((run) => run.scopeId === scopeId) ?? null;

export const scanProfilesApi = {
  list: () => reply(SCAN_PROFILES),
  config: () => reply(SCAN_PROFILE_CONFIG),
  passiveScanners: () => reply(PASSIVE_SCANNERS),
};

export const authProfilesApi = {
  list: ({
    targetId,
    status,
  }: {
    targetId: string;
    status?: AuthProfileStatus;
  }) =>
    reply(
      AUTH_PROFILES.filter(
        (profile) =>
          profile.targetId === targetId && accepts(status, profile.status),
      ),
    ),
};

/** The last test of a version that proved the sign-in. */
export const authProof = (versionId: string) =>
  AUTH_PROOF.profile.versionId === versionId ? AUTH_PROOF : null;

export const scanExecutionsApi = {
  list: (
    filters: {
      projectId?: string;
      targetId?: string;
      status?: ScanExecutionStatus;
      /** ISO dates. */
      from?: string;
      to?: string;
    } = {},
  ) =>
    reply(
      SCANS.filter(
        (scan) =>
          accepts(filters.projectId, scan.projectId) &&
          accepts(filters.targetId, scan.target.id) &&
          accepts(filters.status, scan.status) &&
          (!filters.from || scan.queuedAt >= filters.from) &&
          (!filters.to || scan.queuedAt <= filters.to),
      ),
    ),
  detail: (id: string) => byId(SCANS, id, "Scan"),
  logs: (id: string, page?: { limit?: number }) =>
    paged(SCAN_LOGS[id] ?? [], page),
  discoveredUrls: (
    id: string,
    {
      inScope,
      source,
      search,
      ...page
    }: {
      inScope?: boolean;
      source?: string;
      search?: string;
      page?: number;
      limit?: number;
    } = {},
  ) =>
    paged(
      (DISCOVERED_URLS[id] ?? []).filter(
        (row) =>
          accepts(inScope, row.inScope) &&
          accepts(source, row.source) &&
          contains(search, row.url),
      ),
      page,
    ),
  zapPlan: (id: string) =>
    one(
      ZAP_PLANS.find((plan) => plan.scanExecutionId === id),
      "ZAP plan",
    ),
  findings: (id: string) => findingsApi.list({ scanId: id }),
};

export const findingsApi = {
  list: ({
    page,
    limit,
    ...filters
  }: {
    search?: string;
    projectId?: string;
    targetId?: string;
    scanId?: string;
    risk?: FindingRisk;
    confidence?: FindingConfidence;
    status?: ZapFindingStatus;
    aiVerdict?:
      | "TRUE_POSITIVE"
      | "FALSE_POSITIVE"
      | "INCONCLUSIVE"
      | "NO_VERDICT";
    page?: number;
    limit?: number;
  } = {}) =>
    paged(
      FINDINGS.filter(
        (finding) =>
          contains(filters.search, finding.title, finding.url) &&
          accepts(filters.projectId, finding.projectId) &&
          accepts(filters.targetId, finding.target.id) &&
          accepts(filters.scanId, finding.scanExecutionId) &&
          accepts(filters.risk, finding.risk) &&
          accepts(filters.confidence, finding.confidence) &&
          accepts(filters.status, finding.status) &&
          accepts(
            filters.aiVerdict,
            finding.aiVerdict?.verdict ?? "NO_VERDICT",
          ),
      ),
      { page, limit },
    ),
  detail: (id: string) => byId(FINDINGS, id, "Finding"),
};

/** Only one finding carries the documents of a review. */
const documented = <T, E>(findingId: string, data: T, empty: E) =>
  reply<T | E>(findingId === DOCUMENTED_FINDING_ID ? data : empty);

export const aiVerdictApi = {
  get: (findingId: string) =>
    documented(findingId, AI_STATUS, {
      analysisState: "NOT_ANALYSED" as const,
      verdict: null,
      lastRun: null,
    }),
  explanation: (findingId: string) =>
    documented(findingId, AI_EXPLANATION, null),
  httpEvidence: (findingId: string) =>
    documented(findingId, HTTP_EVIDENCE, null),
};

export const verificationPlanApi = {
  get: (findingId: string) => documented(findingId, VERIFICATION_PLAN, null),
};

export const analystDecisionsApi = {
  history: (findingId: string) => documented(findingId, DECISIONS, []),
};

export const reportsApi = { list: () => reply(REPORTS) };

export const activeScanApprovalsApi = {
  list: () => reply(APPROVALS),
  detail: (id: string) => byId(APPROVALS, id, "Approval"),
};

export const activeScanPoliciesApi = {
  list: ({ status }: { status?: ActiveScanPolicyStatus } = {}) =>
    reply(POLICIES.filter((policy) => accepts(status, policy.status))),
  detail: (id: string) => byId(POLICIES, id, "Policy"),
  /** What a version changes in the published one. */
  diff: (versionId: string) => {
    for (const { versions } of POLICIES) {
      const target = versions.find((version) => version.id === versionId);
      const base = versions.find((version) => version.status === "PUBLISHED");
      if (target && base) return reply(comparePolicyVersions(base, target));
    }
    return one(undefined, "Policy version");
  },
};

export const activeScanGuardrailsApi = {
  list: ({
    status,
    environment,
    policyFamily,
  }: {
    status?: ActiveScanGuardrail["status"];
    environment?: TargetEnvironment;
    policyFamily?: string;
  } = {}) =>
    reply<ActiveScanGuardrail[]>(
      GUARDRAILS.filter(
        ({ status: current, latestVersion }) =>
          accepts(status, current) &&
          (!environment ||
            latestVersion?.permittedEnvironments.includes(environment)) &&
          (!policyFamily ||
            latestVersion?.compatiblePolicyFamilies.includes(policyFamily)),
      ),
    ),
  detail: (id: string) => byId(GUARDRAILS, id, "Guardrail"),
};

export const activeScanLaunchIntentsApi = {
  discoverySources: ({ scopeId }: { scopeId: string }) =>
    reply(scopeId === LAUNCH_INTENT.scope.id ? DISCOVERY_SOURCES : []),
};

export { LAUNCH_INTENT, OPENAPI_IMPORT };
