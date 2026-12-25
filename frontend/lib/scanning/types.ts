/** What the scanning screens show. The future API has to answer with these. */

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}
export type TargetEnvironment =
  "LOCAL" | "LAB" | "DEV" | "STAGING" | "PREPROD" | "PROD";

export type ActiveScanApprovalStatus =
  "PENDING" | "APPROVED" | "REJECTED" | "REVOKED" | "EXPIRED" | "CONSUMED";

export type AuthMethod = "BROWSER" | "FORM" | "JSON" | "HTTP" | "SCRIPT";

export interface ActiveScanApproval {
  id: string;
  status: ActiveScanApprovalStatus;
  launchIntentId: string | null;
  intentHash: string | null;
  target: {
    id: string;
    name: string;
    environment: TargetEnvironment;
  } | null;
  scope: { id: string; name: string } | null;
  policyName: string | null;
  guardrailCode: string | null;
  authentication?: {
    mode: "NONE" | "PROFILE";
    profileName?: string | null;
    profileVersionId?: string | null;
    authMethod?: string | null;
  };
  riskLevel: string | null;
  candidateCount: number;
  candidateHash: string | null;
  configHash: string | null;
  requiresApproval: boolean;
  requestedAt: string;
  decidedAt: string | null;
  expiresAt: string | null;
  consumedAt: string | null;
  intentExpiresAt: string | null;
  justification?: string;
  decisionReason?: string | null;
  candidate?: {
    sourceExecutionId: string | null;
    count: number;
    cap: number | null;
    includePatterns: string[];
    excludePatterns: string[];
    preview: string[];
    truncated: boolean;
  };
  configSummary?: {
    policy: string | null;
    policyVersionId: string | null;
    guardrail: string | null;
    guardrailVersionId: string | null;
    attackStrength: string | null;
    alertThreshold: string | null;
    scanDurationMinutes: number | null;
    ruleDurationMinutes: number | null;
    threadsPerHost: number | null;
    requestsPerSecond: number | null;
    httpMethods: string[];
    inputVectors: string[];
    authentication?: {
      mode: "NONE" | "PROFILE";
      profileName?: string | null;
      profileVersionId?: string | null;
      authMethod?: string | null;
    };
  };
}
export type ActiveScanPolicyVersionStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
export type ActiveScanAttackStrength = "LOW" | "MEDIUM" | "HIGH";
export type ActiveScanAlertThreshold = "OFF" | "LOW" | "MEDIUM" | "HIGH";

export interface ActiveScanGuardrailVersion {
  id: string;
  revision: number;
  status: ActiveScanPolicyVersionStatus;
  compatiblePolicyFamilies: string[];
  permittedEnvironments: TargetEnvironment[];
  requiresApproval: boolean;
  defaultAttackStrength: ActiveScanAttackStrength;
  maxAttackStrength: ActiveScanAttackStrength;
  defaultAlertThreshold: ActiveScanAlertThreshold;
  candidateCap: number;
  defaultScanDurationMinutes: number;
  maxScanDurationMinutes: number;
  defaultRuleDurationMinutes: number;
  maxRuleDurationMinutes: number;
  maxAlertsPerRule: number;
  maxResultsToList: number;
  maxHosts: number;
  defaultThreadsPerHost: number;
  maxThreadsPerHost: number;
  defaultRequestsPerSecond: number;
  maxRequestsPerSecond: number;
  defaultHttpMethods: string[];
  allowedHttpMethods: string[];
  defaultContentTypes: string[];
  allowedContentTypes: string[];
  defaultInputVectors: string[];
  allowedInputVectors: string[];
  csrfStrategy: "DISABLED" | "AUTO_IF_SUPPORTED";
  authenticationMode: "NONE" | "OPTIONAL_PROFILE";
  allowedAuthMethods: AuthMethod[];
  bodyInjectionEnabled: boolean;
  maxBodyBytes: number;
  configFingerprint: string;
  publishedAt: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveScanGuardrail {
  id: string;
  code: string;
  name: string;
  description: string | null;
  status: "ACTIVE" | "ARCHIVED";
  latestVersion: ActiveScanGuardrailVersion | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveScanGuardrailDetail extends ActiveScanGuardrail {
  versions: ActiveScanGuardrailVersion[];
}
export type FindingRisk = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type FindingConfidence = "LOW" | "MEDIUM" | "HIGH";
export type ZapFindingStatus = "NEEDS_REVIEW" | "VALIDATED" | "FALSE_POSITIVE";

export interface ZapFinding {
  id: string;
  projectId: string;
  target: { id: string; name: string };
  scanExecutionId: string;
  scanMode: "PASSIVE" | "ACTIVE";
  source: "ZAP";
  title: string;
  risk: FindingRisk;
  confidence: FindingConfidence;
  status: ZapFindingStatus;
  url: string;
  /** Operator-reachable URL on the target's public host; equals `url` when unmapped. */
  displayUrl: string;
  authContext: {
    profileAttached: boolean;
    authenticated: boolean;
    authProven: boolean;
  } | null;
  protectedRoute: boolean | null;
  method: string | null;
  parameter: string | null;
  evidence: string | null;
  description: string | null;
  solution: string | null;
  reference: string | null;
  cweId: number | null;
  wascId: number | null;
  zapPluginId: string | null;
  validatedAt: string | null;
  falsePositiveAt: string | null;
  reopenedAt: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  createdAt: string;
  updatedAt: string;
  /** Advisory AI triage. Null when AI is disabled, queued, or unavailable. */
  ai: FindingAiAnalysis | null;
  /** Advisory TP/FP conclusion. Separate from the analyst-owned status above. */
  aiVerdict: FindingAiVerdictSummary | null;
}

interface FindingAiVerdictSummary {
  verdict: AiAgentVerdictValue;
  confidence: AiAgentConfidence;
  provenance: "DETERMINISTIC_HTTP_RECIPE" | "AI_AGENT";
  evidenceStatus: string | null;
  evidenceHashMatches: boolean | null;
  recipeVersion: string | null;
  decidedAt: string;
}

export type AiPriorityTier = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
type AiEvidenceGrade = "A" | "B" | "C" | "D" | "INSUFFICIENT";
export type AiAnalysisState =
  | "PENDING"
  | "RUNNING"
  | "PARTIAL"
  | "AVAILABLE"
  | "STALE"
  | "FAILED"
  | "PURGED";

/**
 * Advisory triage attached to a finding.
 *
 * There is no true/false-positive field, and `tpFpDetermined` is always false.
 * The deterministic likelihood formula was retired after it was measured
 * against ground truth and found to order findings backwards; the agentic
 * workflow replacing it is not validated yet. The UI must say so rather than
 * render an empty verdict that reads as "clean".
 */
export interface FindingAiAnalysis {
  revision: number;
  state: AiAnalysisState;
  /** 0..100 attention ranking. Not a probability and not a truth claim. */
  score: number;
  rawScore: number;
  sourceFloor: number;
  tier: AiPriorityTier;
  evidenceGrade: AiEvidenceGrade;
  limitations: string[];
  analysedAt: string;
  tpFpDetermined: false;
}

// ─── The agentic plane an analyst can actually read ───────
//
// Three judgements travel together on this surface and must never be conflated
// (doc 16 §8). They are typed separately here for the same reason they are
// rendered differently:
//
//   * FindingAiAnalysis   — deterministic PRIORITY. Review order. Claims no truth.
//   * AiAgentVerdict      — agentic VERDICT. Advisory, abstainable, never authoritative.
//   * AnalystDecision     — the analyst LABEL. The only authoritative disposition.

export type AiAgentVerdictValue =
  | "TRUE_POSITIVE"
  | "FALSE_POSITIVE"
  /** The evidence available could not settle the question. A real answer. */
  | "INCONCLUSIVE"
  /**
   * Not a vulnerability claim at all — a deterministic recipe confirmed a
   * purely descriptive ZAP identification (e.g. "this looks like a login
   * request"). Never directional; never produced by the reasoning loop.
   */
  | "INFORMATIONAL";

export type AiAgentConfidence = "HIGH" | "MEDIUM" | "LOW";

/**
 * The DETECTION axis — is the scanner's observation real? Separate from the
 * verdict and from impact, because detection is not impact: a Content-Security-
 * Policy header can be genuinely absent (CONFIRMED) and carry no security impact
 * on a page with no attacker-influenced inline script. `null` on v1 verdicts,
 * which never split the two.
 */
export type AiDetectionVerdict = "CONFIRMED" | "REFUTED" | "UNKNOWN";

/**
 * The IMPACT axis — given a confirmed detection, is it a vulnerability? A
 * confirmed detection that is NOT_SECURITY_RELEVANT is a false positive AS A
 * SECURITY FINDING; one whose impact NEEDS_CONTEXT is a human's call, never an
 * automatic true positive. `null` on v1 verdicts.
 */
export type AiSecurityAssessment =
  | "SECURITY_RELEVANT"
  | "NOT_SECURITY_RELEVANT"
  | "NEEDS_CONTEXT";

/**
 * One action the agent took and what it observed.
 *
 * `cited` is computed server-side per step so the UI cannot mis-render which
 * steps actually supported the conclusion — a verdict without its citations is
 * an assertion; with them it is an argument a human can check.
 */
export interface AiVerdictStep {
  stepIndex: number;
  actionKind: "CALL_TOOL" | "CONCLUDE" | "ABSTAIN";
  tool: string | null;
  reasoning: string;
  observationOk: boolean;
  observationSummary: string;
  observationErrorCode: string | null;
  latencyMs: number;
  cited: boolean;
}

/**
 * How this verdict was reached. `DETERMINISTIC_HTTP_RECIPE` and `REUSED`
 * (which only ever borrows a recipe-backed verdict — see backend
 * `VerdictReuseService`) both trace back to a deterministic recipe;
 * `AI_AGENT` is the LLM reasoning loop, still gated by the same recipe
 * (`recipeBacks`) before it can publish anything directional.
 */
type AiVerdictProvenance =
  | "DETERMINISTIC_HTTP_RECIPE"
  | "AI_AGENT"
  | "REUSED";

/** Advisory agentic verdict with the trace it was reasoned from. */
export interface AiAgentVerdict {
  publicId: string;
  verdict: AiAgentVerdictValue;
  confidence: AiAgentConfidence;
  rationale: string;
  supportingStepIndexes: number[];
  contradictingStepIndexes: number[];
  /**
   * The two axes behind `verdict`, surfaced separately so the UI can show WHY a
   * confirmed detection is not necessarily a true positive. Both `null` on
   * v1-legacy verdicts, which never split detection from impact.
   */
  detectionVerdict: AiDetectionVerdict | null;
  securityAssessment: AiSecurityAssessment | null;
  /** NULL on a reused verdict — nothing reviewed it for THIS finding. */
  criticAccepted: boolean | null;
  criticModelCalled: boolean | null;
  criticIssues: unknown;
  guardVetoed: boolean;
  provenance: AiVerdictProvenance;
  /** The deterministic recipe's own facts backing this verdict, if any. */
  evidence?: {
    status: string | null;
    recipeVersion: string | null;
    integrityVerified: boolean;
    decision: string | null;
    reasonCodes: string[];
  } | null;
  explanationStatus: "AVAILABLE" | "PENDING" | "FAILED" | "NOT_REQUIRED";
  reuse?: {
    isReused: boolean;
    sourceCriticAccepted: boolean | null;
    reuseValidated: boolean | null;
    derivedFromFindingPublicId: string | null;
    derivedFromVerdictPublicId: string | null;
  } | null;
  run?: {
    publicId: string;
    state: string;
    stopReason: string | null;
    stepCount: number;
    modelRevision: string;
    promptVersion: string;
    registryVersion: string | null;
    guardPolicyVersion: string | null;
    criticPolicyVersion: string | null;
    startedAt: string | null;
    completedAt: string | null;
  } | null;
  trace?: AiVerdictStep[] | null;
  createdAt: string;
}

/**
 * What the LAST AI run did, whether or not it produced a verdict.
 *
 * `technicalFailure` is the field that matters: it separates "we looked and
 * could not decide" (the policy gate declined — assign an analyst) from "we
 * never got to look" (the compute service was down — restart it). Both leave
 * `verdict` null and used to be indistinguishable.
 */
interface AiRunSummary {
  publicId: string;
  state: string;
  stopReason: string | null;
  lastError: string | null;
  pipelineVersion: string | null;
  revision: number;
  startedAt: string | null;
  completedAt: string | null;
  technicalFailure: boolean;
}

/** Where a finding stands. The detail lives in `lastRun`. */
type FindingAnalysisState =
  /** No run has ever been recorded. */
  | "NOT_ANALYSED"
  /** A run is in flight. */
  | "IN_PROGRESS"
  /** A current verdict exists. */
  | "SETTLED"
  /** A run finished and left no verdict. `lastRun` says why. */
  | "UNSETTLED";

/**
 * The envelope `GET /findings/:id/ai-verdict` returns.
 *
 * It used to return `AiAgentVerdict | null` directly, and `null` meant three
 * different things at once: never analysed, the gate sent it to review, and the
 * last run died on an unreachable model. Reading `.verdict` off the response
 * without unwrapping renders `[object Object]`.
 */
export interface FindingAiStatus {
  analysisState: FindingAnalysisState;
  verdict: AiAgentVerdict | null;
  lastRun: AiRunSummary | null;
}

// ─── HTTP evidence — the captured bytes a deterministic recipe reasoned from ─

/** Already redacted server-side before this ever reaches the client — see
 * `GET /findings/:findingId/http-evidence`. Cookies, tokens, passwords, API
 * keys and secrets are stripped at CAPTURE time, not filtered on the way
 * out; nothing here needs (or gets) a second redaction pass in the UI. */
interface RedactedHttpRequest {
  method: string | null;
  url: string | null;
  httpVersion: string | null;
  contentType: string | null;
  headers: Record<string, string[]>;
  body: string;
  bodyByteLength: number;
  storedBodyByteLength: number;
  bodyTruncated: boolean;
  bodySha256: string;
}

interface RedactedHttpResponse {
  statusCode: number | null;
  reasonPhrase: string | null;
  httpVersion: string | null;
  contentType: string | null;
  headers: Record<string, string[]>;
  body: string;
  bodyByteLength: number;
  storedBodyByteLength: number;
  bodyTruncated: boolean;
  bodySha256: string;
}

export interface HttpEvidenceExchange {
  request: RedactedHttpRequest | null;
  response: RedactedHttpResponse | null;
}

/**
 * The captured, redacted HTTP evidence for one finding — baseline, negative
 * control and attacked request/response, replays, structured diffs, and the
 * recipe's own decision/reason codes/facts. `null` when nothing was
 * captured (no recipe covers this plugin, or the capture window had already
 * closed before this finding was imported) — a normal state, not an error.
 */
export interface FindingHttpEvidence {
  publicId: string;
  captureStatus: "COMPLETE" | "PARTIAL";
  source: "ZAP_ACTIVE_ALERT" | "ZAP_PASSIVE_ALERT";
  schemaVersion: string;
  recipeVersion: string;
  integrityAlgorithm: string;
  integrityHash: string;
  /** Recomputed on every read — never trusted from the row alone. */
  integrityVerified: boolean;
  capturedAt: string;
  request: {
    method: string | null;
    url: string | null;
    contentType: string | null;
    parameter: string | null;
    payload: string | null;
  };
  baseline: HttpEvidenceExchange;
  control: HttpEvidenceExchange;
  attacked: HttpEvidenceExchange;
  replays: HttpEvidenceExchange[];
  httpStatus: {
    baseline: number | null;
    attack: number | null;
    control: number | null;
  };
  replayResult: string;
  diff: {
    baselineAttack: Record<string, unknown>;
    deterministic: Record<string, unknown>;
  };
  verification: {
    decision: string | null;
    recipeId: string | null;
    reasonCodes: string[];
    facts: Record<string, unknown> | null;
  };
  /** The scanner's own flagged value, for highlighting inside the bodies below. */
  matchedValue: string | null;
}

/**
 * One concrete thing an analyst can do to agree or disagree with the verdict.
 *
 * `payload` is INERT TEXT for a person to use at their own judgement. Nothing in
 * the product sends one: there is no endpoint that accepts a check payload and
 * no client method that transmits one, and every payload that reaches here was
 * vetted server-side by a deterministic guard before it was stored.
 */
interface AiVerificationCheck {
  title: string;
  action: string;
  /** Null when the check needs no value — reading a header does not. */
  payload: string | null;
  confirmsTruePositive: string;
  confirmsFalsePositive: string;
}

/** What the server-side guard refused, and why. */
interface AiExplanationGuardIssue {
  code: string;
  detail: string;
  checkIndex: number | null;
}

/**
 * A model-written explanation of a verdict that is already decided.
 *
 * It explains; it does not decide. The verdict, its confidence and its provenance
 * all come from `AiAgentVerdict` and are unaffected by anything here — an
 * explanation that contradicted them is refused server-side and never arrives.
 *
 * Generated on request rather than with the verdict, because generation is
 * serialized on one GPU and most findings are never opened.
 */
export interface AiVerdictExplanation {
  publicId: string;
  summary: string;
  impact: string;
  checks: AiVerificationCheck[];
  /** Questions whose answers would settle or overturn the verdict. */
  feedbackPrompts: string[];
  caveats: string[];
  /** How many model-proposed checks the guard refused. */
  rejectedChecks: number;
  guardIssues: AiExplanationGuardIssue[];
  modelRevision: string;
  promptVersion: string;
  guardPolicyVersion: string;
  /** False once the verdict, evidence or plan it was written from has moved. */
  current: boolean;
  createdAt: string;
}

/**
 * What an analyst concluded. Deliberately NOT the AI's vocabulary: an analyst
 * can also say "real, but does not apply to us" and "I cannot decide yet".
 */
export type AnalystDecisionValue =
  | "CONFIRMED_TRUE_POSITIVE"
  | "CONFIRMED_FALSE_POSITIVE"
  | "INCONCLUSIVE"
  | "NOT_APPLICABLE"
  /** A request, not a decision. */
  | "NEEDS_MORE_EVIDENCE";

export interface AnalystDecision {
  publicId: string;
  findingPublicId: string;
  decision: AnalystDecisionValue;
  rationale: string | null;
  overrideReason: string | null;
  revision: number;
  aiVerdictAtDecision: AiAgentVerdictValue | null;
  aiConfidenceAtDecision: AiAgentConfidence | null;
  aiVerdictPublicId: string | null;
  /** NULL means "there was nothing to agree with", never "disagreed". */
  agreedWithAi: boolean | null;
  isOverride: boolean;
  analyst: { publicId: string; displayName: string | null };
  supersedesDecisionPublicId: string | null;
  supersededAt: string | null;
  isSuperseded: boolean;
  createdAt: string;
}

/** How specific a verification plan is entitled to claim to be. */
export type VerificationPlanBasis = "CLAIM_PROFILE" | "RULE_TYPE" | "GENERIC";

/**
 * One thing a human does, and what they should see if they did it.
 *
 * FOUR FIELDS. There is no command, url or payload field anywhere in the chain
 * — invariant 6 holds that Vunlera has no execution path, and an executable
 * artifact is unrepresentable rather than filtered. The UI must never render a
 * run/send/replay affordance beside these.
 */
interface VerificationPlanStep {
  ordinal: number;
  instruction: string;
  expectation: string;
  /** The SETTLED_BY code this step serves, or "NONE". */
  settles: string;
}

export interface VerificationPlan {
  publicId: string;
  artifactType: "MANUAL_STEPS";
  basis: VerificationPlanBasis;
  templateVersion: string;
  templateCode: string;
  claimClass: string;
  settledBy: string[];
  registryVersion: string | null;
  /** Templates or registry moved since this was built. Unknown counts as stale. */
  stale: boolean;
  /** Always present; states the basis and ends with the inertness sentence. */
  notice: string;
  steps: VerificationPlanStep[];
  redactionCount: number;
  planHash: string;
  supersededAt: string | null;
  createdAt: string;
}

// ─── Reports (PDF / Word exports) ───────────────────────────────────────────

export type ReportScope = "FINDING" | "SCAN" | "PROJECT";

export type ReportStatus =
  | "QUEUED"
  | "ASSEMBLING"
  | "EXPLAINING"
  | "RENDERING"
  | "READY"
  | "FAILED"
  /** Artifacts swept by retention. The record of the export survives. */
  | "EXPIRED";

export type ReportFormat = "PDF" | "DOCX";

/** Statuses at which polling should stop. */
export const TERMINAL_REPORT_STATUSES: readonly ReportStatus[] = [
  "READY",
  "FAILED",
  "EXPIRED",
];

interface ReportArtifact {
  id: string;
  format: ReportFormat;
  filename: string;
  byteSize: number;
  contentType: string;
  renderedAt: string;
}

/**
 * What the bounded explanation phase actually did.
 *
 * Surfaced so a user can see WHY a report has fewer explanations than findings,
 * rather than assuming the missing ones had nothing to say.
 */
interface ReportCoverage {
  findingsIncluded: number;
  explanationsReused: number;
  explanationsGenerated: number;
  explanationsSkipped: number;
  skipReasons: Record<string, number>;
}

export interface Report {
  id: string;
  scope: ReportScope;
  title: string;
  status: ReportStatus;
  progress: number;
  currentPhase: string | null;
  statusMessage: string | null;
  errorCode: string | null;
  project: { id: string; name: string };
  scanId: string | null;
  finding: { id: string; title: string } | null;
  options: {
    includeHttpEvidence: boolean;
    includeReasoningTrace: boolean;
    includeAnalystHistory: boolean;
    generateExplanations: boolean;
    explanationBudget: number;
  };
  coverage: ReportCoverage;
  /** Only formats that have finished rendering are listed here. */
  artifacts: ReportArtifact[];
  /** Everything that was asked for, rendered or not. */
  requestedFormats: ReportFormat[];
  requestedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  expiresAt: string | null;
}
