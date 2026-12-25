import type {
  ActiveScanApproval,
  ActiveScanGuardrailDetail,
  ActiveScanGuardrailVersion,
} from "@/lib/scanning/types";

const CREATED = "2026-12-01T09:00:00.000Z";
const PUBLISHED = "2026-12-10T09:00:00.000Z";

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
