import type {
  ActiveRequestCandidateSnapshot,
  ActiveScanLaunchIntent,
  ActiveScanRequestCandidate,
  ActiveUrlCandidateSnapshot,
  CreateActiveScanLaunchIntentRequest,
} from "@/lib/api/types";

export const OPENAPI_FRONTEND_MAX_BYTES = 750 * 1024;

export function parseOpenApiJson(text: string): Record<string, unknown> {
  if (new TextEncoder().encode(text).byteLength > OPENAPI_FRONTEND_MAX_BYTES) {
    throw new Error("OpenAPI JSON must be 750 KiB or smaller.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("OpenAPI input must be valid JSON.");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("OpenAPI input must be a JSON object.");
  }
  return parsed as Record<string, unknown>;
}

export function isRequestCandidateSnapshot(
  snapshot: ActiveUrlCandidateSnapshot | ActiveRequestCandidateSnapshot,
): snapshot is ActiveRequestCandidateSnapshot {
  return snapshot.shapeVersion === 2 && Array.isArray(snapshot.requests);
}

export function candidateDistributions(
  snapshot: ActiveUrlCandidateSnapshot | ActiveRequestCandidateSnapshot,
) {
  if (!isRequestCandidateSnapshot(snapshot)) {
    return {
      candidateMode: "URL" as const,
      httpMethods: { GET: snapshot.count },
      contentTypes: {} as Record<string, number>,
      inputVectors: { QUERY: snapshot.count, PATH: snapshot.count },
    };
  }
  const httpMethods: Record<string, number> = {};
  const contentTypes: Record<string, number> = {};
  const inputVectors: Record<string, number> = {};
  for (const request of snapshot.requests) {
    increment(httpMethods, request.method);
    if (request.contentType) increment(contentTypes, request.contentType);
    for (const vector of requestVectors(request)) increment(inputVectors, vector);
  }
  return {
    candidateMode: "REQUEST" as const,
    httpMethods,
    contentTypes,
    inputVectors,
  };
}

export function requestVectors(request: ActiveScanRequestCandidate): string[] {
  const vectors = new Set<string>();
  if (request.queryParams.some((item) => item.injectable)) vectors.add("QUERY");
  if (request.pathParams.some((item) => item.injectable)) vectors.add("PATH");
  if (request.body?.kind === "json" && request.body.injectionPointers.length)
    vectors.add("JSON");
  if (
    request.body?.kind === "form" &&
    request.body.fields.some((item) => item.injectable)
  )
    vectors.add("POST_DATA");
  return [...vectors].sort();
}

/** Keeps URL structure and parameter names while never rendering stored values. */
export function valueFreeUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const names = [...new Set([...url.searchParams.keys()])];
    url.search = "";
    for (const name of names) url.searchParams.append(name, "…");
    return url.toString();
  } catch {
    return raw.split("?")[0];
  }
}

export function intentExecutionReadiness(intent: ActiveScanLaunchIntent): {
  ready: boolean;
  blockers: string[];
} {
  if (intent.readiness) {
    return {
      ready: intent.readiness.eligible,
      blockers: intent.readiness.blockers.map((blocker) => blocker.message),
    };
  }
  const blockers = intent.queueDecision.blockers
    .filter((blocker) => blocker.code !== "ACTIVE_SCAN_RUNTIME_GATE_REQUIRED")
    .map((blocker) => blocker.message);
  if (intent.lifecycle.expired) blockers.push("The launch intent has expired.");
  if (intent.lifecycle.consumed) blockers.push("The launch intent was already consumed.");
  if (
    intent.riskDecision.approvalRequired &&
    intent.lifecycle.approval?.status !== "APPROVED"
  )
    blockers.push("An approved intent-bound approval is required.");
  if (intent.queueDecision.releaseGate?.executable === false) {
    const message = intent.queueDecision.releaseGate.message;
    if (message && !blockers.includes(message)) blockers.push(message);
  }
  return { ready: blockers.length === 0, blockers };
}

export function buildLaunchIntentPayload(input: {
  targetId: string;
  scopeId: string;
  policyVersionId: string;
  guardrailVersionId: string;
  authProfileVersionId?: string;
  candidateMode: "URL" | "REQUEST";
  candidateSourceExecutionId: string;
  includePatterns: string[];
  excludePatterns: string[];
  overrides: NonNullable<CreateActiveScanLaunchIntentRequest["overrides"]>;
}): CreateActiveScanLaunchIntentRequest {
  return {
    targetId: input.targetId,
    scopeId: input.scopeId,
    policyVersionId: input.policyVersionId,
    guardrailVersionId: input.guardrailVersionId,
    ...(input.authProfileVersionId
      ? { authProfileVersionId: input.authProfileVersionId }
      : {}),
    candidateMode: input.candidateMode,
    candidateSourceExecutionId: input.candidateSourceExecutionId,
    includePatterns: input.includePatterns,
    excludePatterns: input.excludePatterns,
    overrides:
      input.candidateMode === "REQUEST"
        ? input.overrides
        : {
            ...input.overrides,
            httpMethods: ["GET"],
            contentTypes: [],
            inputVectors: ["QUERY", "PATH"],
          },
    riskAcknowledged: true,
  };
}

function increment(target: Record<string, number>, key: string) {
  target[key] = (target[key] ?? 0) + 1;
}
