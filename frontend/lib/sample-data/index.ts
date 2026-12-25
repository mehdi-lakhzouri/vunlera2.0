/**
 * Stands in for the API of the findings, the reports and the active scans, which does
 * not exist yet. It only reads: the screens keep their write buttons disabled. Delete
 * this folder with it.
 */
import { ApiError } from "@/lib/api/errors";
import type {
  ActiveScanGuardrail,
  FindingConfidence,
  FindingRisk,
  PaginationMeta,
  TargetEnvironment,
  ZapFindingStatus,
} from "@/lib/scanning/types";
import { APPROVALS, GUARDRAILS } from "./active-scan";
import {
  AI_EXPLANATION,
  AI_STATUS,
  DECISIONS,
  DOCUMENTED_FINDING_ID,
  FINDINGS,
  FINDING_SCANS,
  HTTP_EVIDENCE,
  VERIFICATION_PLAN,
} from "./findings";
import { REPORTS } from "./reports";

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

/** The scans that a finding may come from, to filter the list. */
export const findingScansApi = { list: () => reply(FINDING_SCANS) };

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
