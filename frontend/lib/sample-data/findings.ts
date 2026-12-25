import type {
  AiVerdictExplanation,
  AnalystDecision,
  FindingAiStatus,
  FindingHttpEvidence,
  HttpEvidenceExchange,
  VerificationPlan,
  ZapFinding,
} from "@/lib/scanning/types";

const SEEN = "2026-12-19T09:24:00.000Z";
const BASE = "http://juice-shop:3000";

/** What most of the findings have in common. */
const finding = (
  data: Pick<
    ZapFinding,
    "id" | "title" | "risk" | "confidence" | "url" | "zapPluginId" | "cweId"
  > &
    Partial<ZapFinding>,
): ZapFinding => ({
  projectId: "prj_storefront",
  target: { id: "tgt_juice_shop", name: "OWASP Juice Shop" },
  scanExecutionId: "scn_passive",
  scanMode: "PASSIVE",
  source: "ZAP",
  status: "NEEDS_REVIEW",
  displayUrl: data.url,
  authContext: null,
  protectedRoute: false,
  method: "GET",
  parameter: null,
  evidence: null,
  description: null,
  solution: null,
  reference: null,
  wascId: 15,
  validatedAt: null,
  falsePositiveAt: null,
  reopenedAt: null,
  firstSeenAt: SEEN,
  lastSeenAt: SEEN,
  createdAt: SEEN,
  updatedAt: SEEN,
  ai: null,
  aiVerdict: null,
  ...data,
});

const agentVerdict = (
  verdict: NonNullable<ZapFinding["aiVerdict"]>["verdict"],
  confidence: NonNullable<ZapFinding["aiVerdict"]>["confidence"],
): ZapFinding["aiVerdict"] => ({
  verdict,
  confidence,
  provenance: "AI_AGENT",
  evidenceStatus: null,
  evidenceHashMatches: null,
  recipeVersion: null,
  decidedAt: SEEN,
});

export const FINDING_SCANS = [
  { id: "scn_active", label: "Active scan, 1 finding" },
  { id: "scn_passive", label: "Passive scan, 5 findings" },
];

/** The only one with a verdict, an evidence, a plan and decisions. */
export const DOCUMENTED_FINDING_ID = "fnd_sql_injection";

export const FINDINGS: ZapFinding[] = [
  finding({
    id: DOCUMENTED_FINDING_ID,
    title: "SQL Injection",
    risk: "HIGH",
    status: "VALIDATED",
    validatedAt: SEEN,
    confidence: "MEDIUM",
    url: `${BASE}/rest/products/search?q=`,
    zapPluginId: "40018",
    cweId: 89,
    wascId: 19,
    scanExecutionId: "scn_active",
    scanMode: "ACTIVE",
    parameter: "q",
    evidence: "SQLITE_ERROR",
    description:
      "The value of the parameter reaches the database query without being escaped.",
    solution:
      "Use parameterised queries, and do not return database errors to the client.",
    reference:
      "https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html",
    ai: {
      revision: 1,
      state: "AVAILABLE",
      score: 86,
      rawScore: 86,
      sourceFloor: 60,
      tier: "CRITICAL",
      evidenceGrade: "A",
      limitations: [],
      analysedAt: SEEN,
      tpFpDetermined: false,
    },
    aiVerdict: {
      verdict: "TRUE_POSITIVE",
      confidence: "HIGH",
      provenance: "DETERMINISTIC_HTTP_RECIPE",
      evidenceStatus: "COMPLETE",
      evidenceHashMatches: true,
      recipeVersion: "1.0.0",
      decidedAt: SEEN,
    },
  }),
  finding({
    id: "fnd_csp",
    title: "Content Security Policy (CSP) Header Not Set",
    risk: "MEDIUM",
    confidence: "HIGH",
    url: `${BASE}/`,
    zapPluginId: "10038",
    cweId: 693,
    status: "VALIDATED",
    validatedAt: SEEN,
    description: "The response sets no Content-Security-Policy header.",
    solution: "Send a Content-Security-Policy header on every page.",
    aiVerdict: agentVerdict("TRUE_POSITIVE", "HIGH"),
  }),
  finding({
    id: "fnd_cors",
    title: "Cross-Domain Misconfiguration",
    risk: "MEDIUM",
    confidence: "MEDIUM",
    url: `${BASE}/assets/public/favicon_js.ico`,
    zapPluginId: "10098",
    cweId: 264,
    evidence: "Access-Control-Allow-Origin: *",
    description: "Any origin may read this response.",
    solution: "Limit the allowed origins to the ones that need the resource.",
    aiVerdict: agentVerdict("INCONCLUSIVE", "LOW"),
  }),
  finding({
    id: "fnd_cookie",
    title: "Cookie No HttpOnly Flag",
    risk: "LOW",
    confidence: "MEDIUM",
    url: `${BASE}/rest/user/login`,
    zapPluginId: "10010",
    cweId: 1004,
    method: "POST",
    parameter: "language",
    evidence: "Set-Cookie: language",
    description: "A script can read this cookie.",
    solution: "Set the HttpOnly flag on cookies that scripts do not need.",
  }),
  finding({
    id: "fnd_timestamp",
    title: "Timestamp Disclosure - Unix",
    risk: "LOW",
    confidence: "LOW",
    url: `${BASE}/main.js`,
    zapPluginId: "10096",
    cweId: 497,
    status: "FALSE_POSITIVE",
    falsePositiveAt: SEEN,
    evidence: "1734944650",
    description: "The response contains what looks like a timestamp.",
    aiVerdict: agentVerdict("FALSE_POSITIVE", "HIGH"),
  }),
  finding({
    id: "fnd_modern_app",
    title: "Modern Web Application",
    risk: "INFO",
    confidence: "MEDIUM",
    url: `${BASE}/`,
    zapPluginId: "10109",
    cweId: null,
    description: "The application relies on scripts: use a browser to explore it.",
  }),
];

export const AI_STATUS: FindingAiStatus = {
  analysisState: "SETTLED",
  verdict: {
    publicId: "vrd_1",
    verdict: "TRUE_POSITIVE",
    confidence: "HIGH",
    rationale:
      "The quote breaks the query and the response returns a database error. The control request, without the quote, answers normally.",
    supportingStepIndexes: [],
    contradictingStepIndexes: [],
    detectionVerdict: "CONFIRMED",
    securityAssessment: "SECURITY_RELEVANT",
    criticAccepted: null,
    criticModelCalled: false,
    criticIssues: null,
    guardVetoed: false,
    provenance: "DETERMINISTIC_HTTP_RECIPE",
    evidence: {
      status: "COMPLETE",
      recipeVersion: "1.0.0",
      integrityVerified: true,
      decision: "TRUE_POSITIVE",
      reasonCodes: ["DATABASE_ERROR_ONLY_WITH_PAYLOAD"],
    },
    explanationStatus: "AVAILABLE",
    reuse: null,
    run: null,
    trace: null,
    createdAt: SEEN,
  },
  lastRun: null,
};

export const AI_EXPLANATION: AiVerdictExplanation = {
  publicId: "exp_1",
  summary:
    "The search box passes its text straight into a database query. Adding a quote changes the query, and the application answers with the error of its database.",
  impact:
    "An attacker could read other tables through the search, such as accounts, without signing in.",
  checks: [
    {
      title: "Compare one quote with two quotes",
      action: "Search for a product name followed by one quote, then by two.",
      payload: "apple'",
      confirmsTruePositive: "One quote fails with a database error, two do not.",
      confirmsFalsePositive: "Both searches answer the same way.",
    },
  ],
  feedbackPrompts: ["Can the search be reached without signing in?"],
  caveats: ["Only the search route was examined."],
  rejectedChecks: 0,
  guardIssues: [],
  modelRevision: "sample",
  promptVersion: "sample",
  guardPolicyVersion: "sample",
  current: true,
  createdAt: SEEN,
};

const exchange = (
  query: string,
  statusCode: number,
  reasonPhrase: string,
  body: string,
): HttpEvidenceExchange => ({
  request: {
    method: "GET",
    url: `${BASE}/rest/products/search?q=${query}`,
    httpVersion: "HTTP/1.1",
    contentType: null,
    headers: { host: ["juice-shop:3000"], accept: ["application/json"] },
    body: "",
    bodyByteLength: 0,
    storedBodyByteLength: 0,
    bodyTruncated: false,
    bodySha256: "sample",
  },
  response: {
    statusCode,
    reasonPhrase,
    httpVersion: "HTTP/1.1",
    contentType: "application/json",
    headers: { "content-type": ["application/json; charset=utf-8"] },
    body,
    bodyByteLength: body.length,
    storedBodyByteLength: body.length,
    bodyTruncated: false,
    bodySha256: "sample",
  },
});

const ATTACKED = exchange(
  "apple%27",
  500,
  "Internal Server Error",
  '{"error":{"message":"SQLITE_ERROR: syntax error"}}',
);

export const HTTP_EVIDENCE: FindingHttpEvidence = {
  publicId: "evd_1",
  captureStatus: "COMPLETE",
  source: "ZAP_ACTIVE_ALERT",
  schemaVersion: "1",
  recipeVersion: "1.0.0",
  integrityAlgorithm: "sha256",
  integrityHash: "sample",
  integrityVerified: true,
  capturedAt: SEEN,
  request: {
    method: "GET",
    url: `${BASE}/rest/products/search?q=apple%27`,
    contentType: null,
    parameter: "q",
    payload: "apple'",
  },
  baseline: exchange(
    "apple",
    200,
    "OK",
    '{"status":"success","data":[{"id":1,"name":"Apple Juice"}]}',
  ),
  control: exchange("applex", 200, "OK", '{"status":"success","data":[]}'),
  attacked: ATTACKED,
  replays: [ATTACKED],
  httpStatus: { baseline: 200, attack: 500, control: 200 },
  replayResult: "REPRODUCED",
  diff: {
    baselineAttack: { statusChanged: true, bodyChanged: true },
    deterministic: {
      databaseErrorInAttack: true,
      databaseErrorInControl: false,
    },
  },
  verification: {
    decision: "TRUE_POSITIVE",
    recipeId: "sqli-error-based",
    reasonCodes: ["DATABASE_ERROR_ONLY_WITH_PAYLOAD"],
    facts: { engine: "SQLite", replays: 1 },
  },
  matchedValue: "SQLITE_ERROR",
};

export const VERIFICATION_PLAN: VerificationPlan = {
  publicId: "pln_1",
  artifactType: "MANUAL_STEPS",
  basis: "RULE_TYPE",
  templateVersion: "1",
  templateCode: "SQL_INJECTION",
  claimClass: "INJECTION",
  settledBy: ["RECORDED_RESPONSE"],
  registryVersion: "1",
  stale: false,
  notice:
    "These steps are for a person to follow: nothing in Vunlera can execute them.",
  steps: [
    {
      ordinal: 1,
      instruction: "Open the product search and look for “apple”.",
      expectation: "The list shows the matching products.",
      settles: "RECORDED_RESPONSE",
    },
    {
      ordinal: 2,
      instruction: "Repeat the search with a quote at the end.",
      expectation: "A database error appears only with the quote.",
      settles: "EVIDENCE_SPECIFICITY",
    },
  ],
  redactionCount: 0,
  planHash: "sample",
  supersededAt: null,
  createdAt: SEEN,
};

const decision = (
  revision: number,
  data: Partial<AnalystDecision>,
): AnalystDecision => ({
  publicId: `dec_${revision}`,
  findingPublicId: DOCUMENTED_FINDING_ID,
  decision: "CONFIRMED_TRUE_POSITIVE",
  rationale: null,
  overrideReason: null,
  revision,
  aiVerdictAtDecision: "TRUE_POSITIVE",
  aiConfidenceAtDecision: "HIGH",
  aiVerdictPublicId: "vrd_1",
  agreedWithAi: true,
  isOverride: false,
  analyst: { publicId: "usr_sample", displayName: "Sample analyst" },
  supersedesDecisionPublicId: null,
  supersededAt: null,
  isSuperseded: false,
  createdAt: SEEN,
  ...data,
});

/** Latest first. */
export const DECISIONS: AnalystDecision[] = [
  decision(2, {
    rationale: "Reproduced by hand: the error appears only with the quote.",
    supersedesDecisionPublicId: "dec_1",
    createdAt: "2026-12-19T14:10:00.000Z",
  }),
  decision(1, {
    decision: "NEEDS_MORE_EVIDENCE",
    rationale: "To be replayed on the lab before it is confirmed.",
    agreedWithAi: null,
    isSuperseded: true,
    supersededAt: "2026-12-19T14:10:00.000Z",
  }),
];
