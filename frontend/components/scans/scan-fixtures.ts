import type {
  AuthProfile,
  Project,
  Scan,
  ScanBlocker,
  ScanConfiguration,
  ScanOptions,
  ScanSearchItem,
  ScanSettings,
  ScanType,
  Target,
  ZapPolicy,
  ZapPolicyRule,
} from "@/lib/api/models"

/* What the tests of the scans start from. The numbers are those of the API. */

export const NOW = "2026-12-25T10:00:00.000Z"

export const project = {
  id: "p1",
  name: "Audit",
  status: "ACTIVE",
  isOwner: false,
  memberRole: "PENTESTER",
  owner: { id: "u9", name: "Olive Owner", email: "olive@example.com" },
  engagementStatus: "OPEN",
  engagementStartsAt: "2026-12-01T00:00:00.000Z",
  engagementEndsAt: "2026-12-31T23:59:59.000Z",
} as unknown as Project

export const target = {
  id: "t1",
  projectId: "p1",
  name: "Shop",
  baseUrl: "https://shop.example.com",
  environment: "STAGING",
  status: "ACTIVE",
  scopeStatus: "APPROVED",
  scopeRevision: 3,
  scope: {
    allowedOrigins: ["https://shop.example.com"],
    includePaths: ["/"],
    excludePaths: ["/logout"],
  },
} as unknown as Target

const balanced = {
  traditionalSpider: {
    enabled: true,
    maxDurationMinutes: 5,
    maxDepth: 5,
    maxChildren: 50,
    threadCount: 5,
    maxParseSizeBytes: 524_288,
  },
  clientSpider: {
    enabled: true,
    browser: "firefox-headless",
    maxDurationMinutes: 5,
    maxDepth: 5,
    maxChildren: 50,
    browserCount: 2,
  },
  ajaxSpider: {
    enabled: false,
    browser: "firefox-headless",
    maxDurationMinutes: 5,
    maxDepth: 5,
    maxStates: 50,
    browserCount: 1,
  },
  passiveScan: {
    alertThreshold: "MEDIUM",
    maxAlertsPerRule: 25,
    maxBodySizeBytes: 2_621_440,
    maxWaitMinutes: 10,
    rules: [],
  },
  activeScan: {
    maxDurationMinutes: 30,
    maxRuleDurationMinutes: 5,
    threadCount: 4,
    maxAlertsPerRule: 25,
    requestsPerSecond: null,
    inputs: ["QUERY", "POST_DATA", "PLAIN_BODY"],
    bodyFormats: ["MULTIPART", "XML", "JSON", "GWT", "ODATA", "DWR"],
    excludedParameters: [],
    handleAntiCsrfTokens: true,
    scanAllHeaders: false,
    scanNullJsonValues: false,
    addQueryParameter: false,
    encodeCookieValues: false,
    identifyRequests: false,
    attackStrength: null,
    alertThreshold: null,
    rules: [],
  },
} as unknown as ScanSettings

const fast: ScanSettings = {
  ...balanced,
  traditionalSpider: {
    ...balanced.traditionalSpider,
    maxDurationMinutes: 2,
    maxDepth: 2,
  },
  clientSpider: { ...balanced.clientSpider, enabled: false },
  passiveScan: { ...balanced.passiveScan, maxAlertsPerRule: 10, maxWaitMinutes: 5 },
  activeScan: { ...balanced.activeScan, maxDurationMinutes: 10 },
}

export const policy: ZapPolicy = {
  id: "z1",
  name: "Dev Standard",
  description: "The rules that developers can act on.",
  source: "ADD_ON",
  sourceName: "scanpolicies",
  status: "AVAILABLE",
  enabledRules: 1,
  disabledRules: 1,
  missingRules: 0,
  zapVersion: "2.17.1",
  lastSyncedAt: NOW,
  updatedAt: NOW,
  configurationHash: "b".repeat(64),
  available: true,
  unavailableAt: null,
  createdAt: NOW,
}

/** One that the policy turns on, and one that it does not. */
export const policyRules = [
  {
    pluginId: 40018,
    name: "SQL Injection",
    enabled: true,
    attackStrength: "DEFAULT",
    alertThreshold: "DEFAULT",
    dependencies: [],
    dependenciesAvailable: true,
    available: true,
    maturity: "release",
    addOnId: "ascanrules",
    alerts: [
      { id: "r1", name: "SQL Injection", alertRef: "40018", risk: "HIGH", cweId: 89 },
    ],
  },
  {
    pluginId: 40012,
    name: "Cross Site Scripting (Reflected)",
    enabled: false,
    attackStrength: "DEFAULT",
    alertThreshold: "OFF",
    dependencies: [],
    dependenciesAvailable: true,
    available: true,
    maturity: "release",
    addOnId: "ascanrules",
    alerts: [],
  },
] as unknown as ZapPolicyRule[]

export const profile = {
  id: "a1",
  projectId: "p1",
  targetId: "t1",
  name: "Customer",
  role: "Customer account",
  testIdentity: "alice@example.com",
  method: "BROWSER",
  status: "VERIFIED",
  verifiedAt: NOW,
  lastTest: null,
} as unknown as AuthProfile

const KB = 1024
export const options = {
  types: [
    { type: "DISCOVERY", blocker: null },
    { type: "BASELINE", blocker: null },
    { type: "ACTIVE", blocker: null },
    { type: "FULL", blocker: null },
  ],
  presets: [
    { preset: "FAST", settings: fast },
    { preset: "BALANCED", settings: balanced },
    { preset: "CUSTOM", settings: balanced },
  ],
  limits: [
    ["autoAnalysis.maxFindings", 1, 500],
    ["traditionalSpider.maxDurationMinutes", 1, 30],
    ["traditionalSpider.maxDepth", 1, 10],
    ["traditionalSpider.maxChildren", 1, 100],
    ["traditionalSpider.threadCount", 1, 8],
    ["traditionalSpider.maxParseSizeBytes", 64 * KB, 10_240 * KB],
    ["clientSpider.maxDurationMinutes", 1, 30],
    ["clientSpider.maxDepth", 1, 10],
    ["clientSpider.maxChildren", 1, 100],
    ["clientSpider.browserCount", 1, 4],
    ["ajaxSpider.maxDurationMinutes", 1, 30],
    ["ajaxSpider.maxDepth", 1, 10],
    ["ajaxSpider.maxStates", 1, 500],
    ["ajaxSpider.browserCount", 1, 4],
    ["passiveScan.maxAlertsPerRule", 1, 100],
    ["passiveScan.maxBodySizeBytes", 64 * KB, 10_240 * KB],
    ["passiveScan.maxWaitMinutes", 1, 30],
    ["activeScan.maxDurationMinutes", 1, 120],
    ["activeScan.maxRuleDurationMinutes", 1, 60],
    ["activeScan.threadCount", 1, 20],
    ["activeScan.maxAlertsPerRule", 1, 100],
    ["activeScan.requestsPerSecond", 1, 200],
  ].map(([field, minimum, maximum]) => ({ field, minimum, maximum })),
  engines: [
    { engine: "TRADITIONAL_SPIDER", available: true },
    { engine: "CLIENT_SPIDER", available: true },
    { engine: "AJAX_SPIDER", available: true },
    { engine: "OPENAPI_IMPORT", available: true },
    { engine: "GRAPHQL_IMPORT", available: false },
    { engine: "SOAP_IMPORT", available: true },
  ],
} as unknown as ScanOptions

export const configuration = {
  version: 1,
  type: "BASELINE",
  preset: "BALANCED",
  scope: { ...target.scope, revision: 3, baseUrl: target.baseUrl },
  traditionalSpider: balanced.traditionalSpider,
  clientSpider: balanced.clientSpider,
  ajaxSpider: balanced.ajaxSpider,
  apiImport: null,
  passiveScan: balanced.passiveScan,
  activePolicy: null,
  activeScan: null,
  activeRules: [],
  authentication: null,
  zapVersion: "2.17.1",
} as unknown as ScanConfiguration

export const scan: Scan = {
  id: "s1",
  projectId: "p1",
  targetId: "t1",
  name: "Nightly",
  type: "BASELINE",
  preset: "BALANCED",
  status: "READY",
  policyId: null,
  authProfileId: null,
  step: null,
  progress: null,
  error: null,
  summary: null,
  queuedAt: null,
  startedAt: null,
  finishedAt: null,
  durationSeconds: null,
  validatedAt: NOW,
  archivedAt: null,
  importedAt: null,
  createdBy: "u1",
  createdAt: NOW,
  updatedAt: NOW,
  attackRules: null,
  customization: null,
  apiImport: null,
  autoAnalysis: null,
  effectiveConfiguration: configuration,
  configurationHash: "a".repeat(64),
  validatedBy: "u1",
  startedBy: null,
  cancelRequestedAt: null,
  updatedBy: null,
}

export const summary = {
  resources: 12,
  messages: 340,
  alerts: { high: 1, medium: 2, low: 3, informational: 4 },
  pendingAnalysis: 0,
  signIn: null,
  apiImport: null,
  attack: null,
  callbacks: null,
  analysis: null,
  retries: 0,
  partial: false,
  warnings: [],
} satisfies Scan["summary"]

export const completed: Scan = {
  ...scan,
  status: "COMPLETED",
  queuedAt: NOW,
  startedAt: NOW,
  finishedAt: NOW,
  startedBy: "u1",
  durationSeconds: 185,
  summary,
}

/** As the list across the projects gives it. */
export const listed = (
  values: Partial<Scan & ScanSearchItem> = {},
): ScanSearchItem => ({
  ...completed,
  projectName: project.name,
  targetName: target.name,
  creator: {
    id: "u1",
    name: "Ada",
    email: "ada@example.com",
  } as ScanSearchItem["creator"],
  canEdit: true,
  ...values,
})

/** The options when this blocks some of the types. */
export const withBlocker = (
  code: ScanBlocker,
  types: ScanType[] = ["ACTIVE", "FULL"],
  missingAddOns: string[] = [],
): ScanOptions => ({
  ...options,
  types: options.types.map((option) => ({
    ...option,
    blocker: types.includes(option.type) ? { code, missingAddOns } : null,
  })),
})
