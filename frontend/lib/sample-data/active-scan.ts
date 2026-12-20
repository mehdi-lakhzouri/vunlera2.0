import type {
  ActiveScanApproval,
  ActiveScanDiscoverySource,
  ActiveScanGuardrailDetail,
  ActiveScanGuardrailVersion,
  ActiveScanLaunchIntent,
  ActiveScanPolicyDetail,
  ActiveScanPolicyRule,
  ActiveScanPolicyVersion,
  ActiveScanPolicyVersionDiff,
  ImportOpenApiResult,
} from "@/lib/scanning/types";

const CREATED = "2026-12-01T09:00:00.000Z";
const PUBLISHED = "2026-12-10T09:00:00.000Z";

const rule = (
  id: string,
  name: string,
  category: string,
  data: Partial<ActiveScanPolicyRule> = {},
): ActiveScanPolicyRule => ({
  id,
  name,
  category,
  enabled: true,
  attackStrength: "LOW",
  alertThreshold: "MEDIUM",
  policyId: "0",
  ...data,
});

const RULES: ActiveScanPolicyRule[] = [
  rule("6", "Path Traversal", "Server Security"),
  rule("40012", "Cross Site Scripting (Reflected)", "Injection"),
  rule("40014", "Cross Site Scripting (Persistent)", "Injection", {
    enabled: false,
  }),
  rule("40018", "SQL Injection", "Injection"),
  rule("90019", "Server Side Code Injection", "Injection"),
];

const TUNED_RULES = RULES.map((item) =>
  item.id === "40018" ? { ...item, attackStrength: "MEDIUM" as const } : item,
);

const version = (
  id: string,
  number: number,
  status: ActiveScanPolicyVersion["status"],
  rules = RULES,
): ActiveScanPolicyVersion => ({
  id,
  version: number,
  status,
  baseZapPolicyName: "Default Policy",
  defaultAttackStrength: "LOW",
  defaultAlertThreshold: "MEDIUM",
  ruleCount: rules.length,
  runnableRuleCount: rules.filter((item) => item.enabled).length,
  inventoryFingerprint: "sample-inventory",
  publishedAt: status === "DRAFT" ? null : PUBLISHED,
  archivedAt: status === "ARCHIVED" ? PUBLISHED : null,
  createdAt: CREATED,
  updatedAt: PUBLISHED,
  rules,
  sourceSnapshot: { zapVersion: "2.17.0" },
});

/** The catalogue fields that repeat what the versions say, latest first. */
const policy = (
  data: Pick<
    ActiveScanPolicyDetail,
    "id" | "displayName" | "description" | "source" | "versions"
  > &
    Partial<ActiveScanPolicyDetail>,
): ActiveScanPolicyDetail => ({
  catalogKey: data.id,
  familyKey: "injection",
  status: "ACTIVE",
  zapPolicyName: data.source === "CUSTOM" ? null : data.displayName,
  readOnly: data.source !== "CUSTOM",
  lastSyncedAt: data.source === "CUSTOM" ? null : PUBLISHED,
  latestVersion: data.versions[0] ?? null,
  publishedVersion:
    data.versions.find((item) => item.status === "PUBLISHED") ?? null,
  draftVersion: data.versions.find((item) => item.status === "DRAFT") ?? null,
  archivedAt: null,
  createdAt: CREATED,
  updatedAt: PUBLISHED,
  ...data,
});

export const POLICIES: ActiveScanPolicyDetail[] = [
  policy({
    id: "asp_injection",
    displayName: "Injection",
    description: "Rules that look for injection in the parameters.",
    source: "OFFICIAL",
    versions: [version("apv_injection_1", 1, "PUBLISHED")],
  }),
  policy({
    id: "asp_storefront",
    displayName: "Storefront injection",
    description: "Tuned for the shop: more attempts on the database rules.",
    source: "CUSTOM",
    versions: [
      version("apv_storefront_2", 2, "DRAFT", TUNED_RULES),
      version("apv_storefront_1", 1, "PUBLISHED"),
    ],
  }),
  policy({
    id: "asp_api",
    displayName: "API",
    description: "Rules that fit a service without pages.",
    source: "ZAP_EXTERNAL",
    familyKey: "api",
    versions: [version("apv_api_1", 1, "PUBLISHED")],
  }),
  policy({
    id: "asp_retired",
    displayName: "Autumn campaign",
    description: null,
    source: "CUSTOM",
    status: "ARCHIVED",
    archivedAt: PUBLISHED,
    versions: [version("apv_retired_1", 1, "ARCHIVED")],
  }),
];

const reference = ({ id, version: number, status }: ActiveScanPolicyVersion) => ({
  versionPublicId: id,
  version: number,
  status,
});

/** Two versions of one policy, compared. */
export function comparePolicyVersions(
  base: ActiveScanPolicyVersion,
  target: ActiveScanPolicyVersion,
): ActiveScanPolicyVersionDiff {
  const scalar = (before: string, after: string) => ({
    before,
    after,
    changed: before !== after,
  });
  const strength = scalar(
    base.defaultAttackStrength,
    target.defaultAttackStrength,
  );
  const threshold = scalar(
    base.defaultAlertThreshold,
    target.defaultAlertThreshold,
  );
  const has = (rules: ActiveScanPolicyRule[], id: string) =>
    rules.some((item) => item.id === id);
  const added = target.rules.filter((item) => !has(base.rules, item.id));
  const removed = base.rules.filter((item) => !has(target.rules, item.id));
  const changed = target.rules.flatMap((after) => {
    const before = base.rules.find((item) => item.id === after.id);
    return before &&
      (before.enabled !== after.enabled ||
        before.attackStrength !== after.attackStrength ||
        before.alertThreshold !== after.alertThreshold)
      ? [
          {
            id: after.id,
            name: after.name,
            category: after.category,
            before,
            after,
          },
        ]
      : [];
  });
  return {
    base: reference(base),
    target: reference(target),
    defaultAttackStrength: strength,
    defaultAlertThreshold: threshold,
    ruleCountBefore: base.ruleCount,
    ruleCountAfter: target.ruleCount,
    added,
    removed,
    changed,
    fingerprintChanged:
      base.inventoryFingerprint !== target.inventoryFingerprint,
    identical:
      !strength.changed &&
      !threshold.changed &&
      added.length + removed.length + changed.length === 0,
  };
}

const guardrailVersion = (
  id: string,
  data: Partial<ActiveScanGuardrailVersion>,
): ActiveScanGuardrailVersion => ({
  id,
  revision: 1,
  status: "PUBLISHED",
  compatiblePolicyFamilies: ["injection", "api"],
  permittedEnvironments: ["LOCAL", "LAB", "DEV"],
  requiresApproval: false,
  defaultAttackStrength: "LOW",
  maxAttackStrength: "MEDIUM",
  defaultAlertThreshold: "MEDIUM",
  candidateCap: 25,
  defaultScanDurationMinutes: 15,
  maxScanDurationMinutes: 30,
  defaultRuleDurationMinutes: 2,
  maxRuleDurationMinutes: 5,
  maxAlertsPerRule: 10,
  maxResultsToList: 100,
  maxHosts: 1,
  defaultThreadsPerHost: 2,
  maxThreadsPerHost: 4,
  defaultRequestsPerSecond: 5,
  maxRequestsPerSecond: 10,
  defaultHttpMethods: ["GET"],
  allowedHttpMethods: ["GET"],
  defaultContentTypes: [],
  allowedContentTypes: [],
  defaultInputVectors: ["QUERY", "PATH"],
  allowedInputVectors: ["QUERY", "PATH"],
  csrfStrategy: "AUTO_IF_SUPPORTED",
  authenticationMode: "OPTIONAL_PROFILE",
  allowedAuthMethods: ["JSON", "FORM", "BROWSER"],
  bodyInjectionEnabled: false,
  maxBodyBytes: 0,
  configFingerprint: `sample-${id}`,
  publishedAt: PUBLISHED,
  archivedAt: null,
  createdAt: CREATED,
  updatedAt: PUBLISHED,
  ...data,
});

const guardrail = (
  data: Pick<
    ActiveScanGuardrailDetail,
    "id" | "code" | "name" | "description" | "versions"
  > &
    Partial<ActiveScanGuardrailDetail>,
): ActiveScanGuardrailDetail => ({
  status: "ACTIVE",
  latestVersion: data.versions[0] ?? null,
  archivedAt: null,
  createdAt: CREATED,
  updatedAt: PUBLISHED,
  ...data,
});

export const GUARDRAILS: ActiveScanGuardrailDetail[] = [
  guardrail({
    id: "asg_lab",
    code: "LAB_SAFE",
    name: "Lab, read requests only",
    description: "Low intensity, GET requests, no body.",
    versions: [
      guardrailVersion("agv_lab_2", { revision: 2 }),
      guardrailVersion("agv_lab_1", {
        status: "ARCHIVED",
        candidateCap: 10,
        archivedAt: PUBLISHED,
      }),
    ],
  }),
  guardrail({
    id: "asg_lab_body",
    code: "LAB_REQUEST_BODY",
    name: "Lab, with request bodies",
    description: "Also tests forms and JSON bodies.",
    versions: [
      guardrailVersion("agv_lab_body_1", {
        defaultHttpMethods: ["GET", "POST"],
        allowedHttpMethods: ["GET", "POST"],
        defaultContentTypes: ["application/json"],
        allowedContentTypes: [
          "application/json",
          "application/x-www-form-urlencoded",
        ],
        defaultInputVectors: ["QUERY", "PATH", "JSON"],
        allowedInputVectors: ["QUERY", "PATH", "POST_DATA", "JSON"],
        bodyInjectionEnabled: true,
        maxBodyBytes: 65_536,
      }),
    ],
  }),
  guardrail({
    id: "asg_staging",
    code: "STAGING_APPROVED",
    name: "Staging, with an approval",
    description: "Every launch waits for the decision of an administrator.",
    versions: [
      guardrailVersion("agv_staging_1", {
        permittedEnvironments: ["STAGING", "PREPROD"],
        requiresApproval: true,
        maxAttackStrength: "LOW",
        maxRequestsPerSecond: 3,
        defaultRequestsPerSecond: 2,
      }),
    ],
  }),
];

const CONFIG_SUMMARY: ActiveScanApproval["configSummary"] = {
  policy: "Storefront injection",
  policyVersionId: "apv_storefront_1",
  guardrail: "STAGING_APPROVED",
  guardrailVersionId: "agv_staging_1",
  attackStrength: "LOW",
  alertThreshold: "MEDIUM",
  scanDurationMinutes: 15,
  ruleDurationMinutes: 2,
  threadsPerHost: 2,
  requestsPerSecond: 2,
  httpMethods: ["GET"],
  inputVectors: ["QUERY", "PATH"],
  authentication: { mode: "NONE" },
};

const approval = (
  data: Pick<ActiveScanApproval, "id" | "status" | "requestedAt"> &
    Partial<ActiveScanApproval>,
): ActiveScanApproval => ({
  launchIntentId: `asi_${data.id}`,
  intentHash: "sample-intent",
  target: {
    id: "tgt_staging_shop",
    name: "Staging storefront",
    environment: "STAGING",
  },
  scope: { id: "scp_public", name: "Public pages" },
  policyName: "Storefront injection",
  guardrailCode: "STAGING_APPROVED",
  authentication: { mode: "NONE" },
  riskLevel: "MEDIUM",
  candidateCount: 3,
  candidateHash: "sample-candidates",
  configHash: "sample-config",
  requiresApproval: true,
  decidedAt: null,
  expiresAt: null,
  consumedAt: null,
  intentExpiresAt: "2026-12-31T18:00:00.000Z",
  justification: "Agreed with the shop team for the maintenance window.",
  decisionReason: null,
  candidate: {
    sourceExecutionId: "scn_passive",
    count: 3,
    cap: 25,
    includePatterns: [],
    excludePatterns: ["/rest/user/logout"],
    preview: [
      "https://staging.shop.example.com/",
      "https://staging.shop.example.com/search?q=…",
      "https://staging.shop.example.com/products/…",
    ],
    truncated: false,
  },
  configSummary: CONFIG_SUMMARY,
  ...data,
});

/** Latest first. */
export const APPROVALS: ActiveScanApproval[] = [
  approval({
    id: "apr_pending",
    status: "PENDING",
    requestedAt: "2026-12-20T08:00:00.000Z",
  }),
  approval({
    id: "apr_approved",
    status: "APPROVED",
    requestedAt: "2026-12-19T16:00:00.000Z",
    decidedAt: "2026-12-19T16:20:00.000Z",
    expiresAt: "2026-12-31T16:20:00.000Z",
    decisionReason: "Window confirmed.",
  }),
  approval({
    id: "apr_rejected",
    status: "REJECTED",
    riskLevel: "HIGH",
    requestedAt: "2026-12-18T11:00:00.000Z",
    decidedAt: "2026-12-18T11:45:00.000Z",
    decisionReason: "Wait for the end of the sales period.",
  }),
  approval({
    id: "apr_consumed",
    status: "CONSUMED",
    riskLevel: "LOW",
    requestedAt: "2026-12-15T09:00:00.000Z",
    decidedAt: "2026-12-15T09:10:00.000Z",
    expiresAt: "2026-12-16T09:10:00.000Z",
    consumedAt: "2026-12-15T10:00:00.000Z",
  }),
];

export const DISCOVERY_SOURCES: ActiveScanDiscoverySource[] = [
  {
    id: "scn_passive",
    finishedAt: "2026-12-19T09:24:00.000Z",
    inScopeUrlCount: 7,
  },
];

export const OPENAPI_IMPORT: ImportOpenApiResult = {
  imported: 2,
  totalOperations: 6,
  redactionCount: 3,
  skipped: {
    methodNotAllowed: 2,
    contentTypeNotAllowed: 0,
    outOfScope: 1,
    duplicate: 0,
    dangerousPath: 1,
  },
};

const POLICY = POLICIES[1];
const POLICY_VERSION = POLICY.versions[1];
const ENABLED_RULES = POLICY_VERSION.rules.filter((item) => item.enabled);
const GUARDRAIL = GUARDRAILS[1];
const GUARDRAIL_VERSION = GUARDRAIL.versions[0];

/** What the preview of a launch looks like once it is frozen. */
export const LAUNCH_INTENT: ActiveScanLaunchIntent = {
  id: "asi_sample",
  snapshotVersion: 2,
  projectId: "prj_storefront",
  target: {
    id: "tgt_juice_shop",
    name: "OWASP Juice Shop",
    environment: "LAB",
    healthStatus: "UP",
  },
  scope: { id: "scp_public", name: "Public pages", status: "ACTIVE" },
  policy: {
    policyId: POLICY.id,
    policyVersionId: POLICY_VERSION.id,
    familyKey: POLICY.familyKey,
    displayName: POLICY.displayName,
    source: POLICY.source,
    version: POLICY_VERSION.version,
    baseZapPolicyName: POLICY_VERSION.baseZapPolicyName,
    inventoryFingerprint: POLICY_VERSION.inventoryFingerprint,
    enabledRuleCount: ENABLED_RULES.length,
    enabledRuleIds: ENABLED_RULES.map((item) => item.id),
    rules: POLICY_VERSION.rules,
  },
  guardrail: {
    guardrailId: GUARDRAIL.id,
    guardrailVersionId: GUARDRAIL_VERSION.id,
    code: GUARDRAIL.code,
    revision: GUARDRAIL_VERSION.revision,
    configFingerprint: GUARDRAIL_VERSION.configFingerprint,
    compatiblePolicyFamilies: GUARDRAIL_VERSION.compatiblePolicyFamilies,
    permittedEnvironments: GUARDRAIL_VERSION.permittedEnvironments,
    requiresApproval: true,
    candidateCapabilities: {
      sourceType: "REQUEST_TEMPLATES",
      httpMethods: ["GET", "POST"],
      contentTypes: ["application/json"],
      inputVectors: ["QUERY", "JSON"],
      carriesRequestBodies: true,
    },
    limits: {},
    csrfStrategy: GUARDRAIL_VERSION.csrfStrategy,
    authenticationMode: GUARDRAIL_VERSION.authenticationMode,
    allowedAuthMethods: GUARDRAIL_VERSION.allowedAuthMethods,
    bodyInjectionEnabled: true,
    maxBodyBytes: GUARDRAIL_VERSION.maxBodyBytes,
  },
  authentication: { mode: "NONE" },
  candidates: {
    shapeVersion: 2,
    sourceType: "OPENAPI_IMPORT",
    sourceExecutionId: "scn_passive",
    sourceRef: "OPENAPI_IMPORT",
    requests: [
      {
        method: "GET",
        url: "http://juice-shop:3000/rest/products/search?q=",
        pathParams: [],
        queryParams: [
          { name: "q", value: "", injectable: true, sensitive: false },
        ],
        headers: [],
        cookies: [],
        contentType: null,
        body: null,
        redactions: [],
      },
      {
        method: "POST",
        url: "http://juice-shop:3000/api/Feedbacks",
        pathParams: [],
        queryParams: [],
        headers: [],
        cookies: [],
        contentType: "application/json",
        body: {
          kind: "json",
          template: { comment: "", rating: 0 },
          injectionPointers: ["/comment"],
        },
        redactions: [],
      },
    ],
    count: 2,
    cap: 25,
    includePatterns: [],
    excludePatterns: [],
    filterSummary: {
      considered: 4,
      included: 2,
      excluded: {
        unsupportedMethod: 0,
        unsupportedContentType: 0,
        disallowedHost: 0,
        outOfScope: 1,
        forbiddenAddress: 0,
        dangerousPath: 1,
        includePattern: 0,
        excludePattern: 0,
        duplicate: 0,
        overCap: 0,
      },
    },
    hash: "sample-candidates",
    resolvedAt: "2026-12-20T08:20:00.000Z",
  },
  effectiveOverrides: {
    attackStrength: "LOW",
    alertThreshold: "MEDIUM",
    candidateCap: 25,
    scanDurationMinutes: 15,
    ruleDurationMinutes: 2,
    maxAlertsPerRule: 10,
    maxResultsToList: 100,
    maxHosts: 1,
    threadsPerHost: 2,
    requestsPerSecond: 5,
    httpMethods: ["GET", "POST"],
    contentTypes: ["application/json"],
    inputVectors: ["QUERY", "JSON"],
    sourceRestrictionsApplied: [],
  },
  riskDecision: {
    level: "MEDIUM",
    score: 45,
    approvalRequired: true,
    approvalStatus: "REQUIRED",
    acknowledged: true,
    acknowledgedBy: "Sample analyst",
    reasons: [
      {
        code: "REQUEST_BODY",
        severity: "WARNING",
        message: "One request writes data in the application.",
      },
    ],
  },
  queueDecision: {
    allowed: false,
    status: "RUNTIME_GATE_REQUIRED",
    blockers: [
      {
        code: "ACTIVE_SCAN_RUNTIME_GATE_REQUIRED",
        message: "The capabilities of ZAP are checked again at launch.",
      },
    ],
  },
  integrity: {
    candidateHash: "sample-candidates",
    configHash: "sample-config",
    intentHash: "sample-intent",
  },
  lifecycle: {
    immutable: true,
    expired: false,
    consumed: false,
    consumedAt: null,
    consumedByExecutionId: null,
    approval: null,
    expiresAt: "2026-12-31T18:00:00.000Z",
    createdAt: "2026-12-20T08:20:00.000Z",
  },
};
