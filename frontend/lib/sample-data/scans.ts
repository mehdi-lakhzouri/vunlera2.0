import type {
  DiscoveredUrl,
  Report,
  ScanExecution,
  ScanLog,
  ZapPlanSnapshot,
} from "@/lib/scanning/types";

const BASE = "http://juice-shop:3000";

const ACTIVE_PROFILE = {
  id: "spf_active",
  code: "VERSIONED_ACTIVE_SCAN",
  name: "Versioned active scan",
};

const activeScan = (
  runtimeId: string,
  completed: number,
  skipped: number,
): ScanExecution["activeScan"] => ({
  profile: "VERSIONED_ACTIVE_SCAN",
  runtimeId,
  candidateCount: 25,
  completedCandidates: completed,
  attemptedCandidates: completed + skipped,
  skippedCandidates: skipped,
  skippedReasonCounts: skipped
    ? [{ reason: "PRIME_FAILED", count: skipped }]
    : [],
  discoverySourceScanId: "scn_passive",
  candidateMode: "URL",
  httpMethods: ["GET"],
  inputVectors: ["QUERY"],
  maxRequestsPerSecond: 5,
});

/** A finished passive scan of the shop, unless told otherwise. */
const scan = (
  data: Pick<ScanExecution, "id" | "queuedAt"> & Partial<ScanExecution>,
): ScanExecution => ({
  projectId: "prj_storefront",
  target: { id: "tgt_juice_shop", name: "OWASP Juice Shop" },
  scope: { id: "scp_public", name: "Public pages" },
  scanProfile: {
    id: "spf_passive",
    code: "PASSIVE_SAFE_SCAN",
    name: "Passive safe scan",
  },
  status: "COMPLETED",
  progress: 100,
  currentPhase: "COMPLETED",
  statusMessage: "Scan completed.",
  requestedBy: { id: "usr_sample", displayName: "Sample analyst" },
  totalAlertsImported: 0,
  findingsCount: 0,
  riskSummary: {},
  errorCode: null,
  errorMessage: null,
  cancelRequestedAt: null,
  zapSpiderScanId: null,
  activeScan: null,
  authenticatedScan: null,
  startedAt: data.queuedAt,
  finishedAt: null,
  createdAt: data.queuedAt,
  updatedAt: data.queuedAt,
  ...data,
});

/** Latest first. */
export const SCANS: ScanExecution[] = [
  scan({
    id: "scn_running",
    queuedAt: "2026-12-20T08:30:00.000Z",
    status: "RUNNING_ACTIVE_SCAN",
    progress: 62,
    currentPhase: "RUNNING_ACTIVE_SCAN",
    statusMessage: "Testing candidate 16 of 25.",
    scanProfile: ACTIVE_PROFILE,
    activeScan: activeScan("4", 15, 1),
  }),
  scan({
    id: "scn_active",
    queuedAt: "2026-12-19T13:00:00.000Z",
    finishedAt: "2026-12-19T13:18:00.000Z",
    scanProfile: ACTIVE_PROFILE,
    totalAlertsImported: 1,
    findingsCount: 1,
    riskSummary: { HIGH: 1 },
    activeScan: activeScan("3", 25, 0),
  }),
  scan({
    id: "scn_passive",
    queuedAt: "2026-12-19T09:10:00.000Z",
    finishedAt: "2026-12-19T09:24:00.000Z",
    totalAlertsImported: 5,
    findingsCount: 5,
    riskSummary: { MEDIUM: 2, LOW: 2, INFO: 1 },
    zapSpiderScanId: "0",
    discovery: {
      regularSpider: { zapScanId: "0", urlCount: 5 },
      ajaxSpider: { enabled: true, zapScanId: null, urlCount: 3 },
      clientSpider: { enabled: false, urlCount: 0 },
      totalDiscoveredUrls: 8,
      sourceCounts: [
        { source: "SPIDER", count: 5 },
        { source: "AJAX_SPIDER", count: 3 },
      ],
    },
    authenticatedScan: {
      profileAttached: true,
      authenticated: true,
      authProven: true,
      profile: {
        id: "apf_customer",
        name: "Juice Shop customer",
        versionId: "apv_1",
        revision: 1,
        authMethod: "JSON",
        sessionManagement: "HEADER",
        verificationStrategy: "POLL",
      },
      zapUserId: "1",
      proof: {
        zapUserName: "customer",
        verificationUrl: `${BASE}/rest/user/whoami`,
      },
      coverage: {
        baseline: { uniqueInScopeUrlCount: 5 },
        authenticated: { uniqueInScopeUrlCount: 7 },
        delta: {
          authenticatedOnlyCount: 2,
          authenticatedOnlyUrlSamples: [
            `${BASE}/rest/basket/1`,
            `${BASE}/rest/order-history`,
          ],
        },
      },
    },
  }),
  scan({
    id: "scn_failed",
    queuedAt: "2026-12-18T16:40:00.000Z",
    finishedAt: "2026-12-18T16:41:00.000Z",
    projectId: "prj_payments",
    target: { id: "tgt_payments", name: "Payments gateway" },
    scope: { id: "scp_payments", name: "Public API v2" },
    status: "FAILED",
    progress: 20,
    currentPhase: "RUNNING_SPIDER",
    statusMessage: "The target stopped answering.",
    errorCode: "TARGET_UNREACHABLE",
    errorMessage: "The target refused the connection three times in a row.",
  }),
];

const log = (
  id: string,
  createdAt: string,
  phase: ScanLog["phase"],
  message: string,
  details: unknown = null,
  level: ScanLog["level"] = "INFO",
): ScanLog => ({ id, level, phase, message, details, createdAt });

export const SCAN_LOGS: Record<string, ScanLog[]> = {
  scn_running: [
    log("log_r1", "2026-12-20T08:30:00.000Z", "QUEUED", "Scan queued."),
    log(
      "log_r2",
      "2026-12-20T08:30:40.000Z",
      "RUNNING_ACTIVE_SCAN",
      "Active scan started.",
      { candidates: 25 },
    ),
  ],
  scn_active: [
    log("log_a1", "2026-12-19T13:00:00.000Z", "QUEUED", "Scan queued."),
    log(
      "log_a2",
      "2026-12-19T13:01:00.000Z",
      "RUNNING_ACTIVE_SCAN",
      "Active scan started.",
      { candidates: 25 },
    ),
    log("log_a3", "2026-12-19T13:18:00.000Z", "COMPLETED", "Scan completed."),
  ],
  scn_passive: [
    log("log_p1", "2026-12-19T09:10:00.000Z", "QUEUED", "Scan queued."),
    log(
      "log_p2",
      "2026-12-19T09:10:04.000Z",
      "VALIDATING_SCOPE",
      "Scope validated.",
      { includeRules: 1, excludeRules: 2 },
    ),
    log(
      "log_p3",
      "2026-12-19T09:10:20.000Z",
      "VERIFYING_AUTHENTICATION",
      "Signed in as customer.",
    ),
    log(
      "log_p4",
      "2026-12-19T09:11:00.000Z",
      "RUNNING_SPIDER",
      "Spider started.",
    ),
    log(
      "log_p5",
      "2026-12-19T09:15:30.000Z",
      "COLLECTING_SPIDER_RESULTS",
      "5 URLs discovered.",
      { inScope: 4 },
    ),
    log(
      "log_p6",
      "2026-12-19T09:19:10.000Z",
      "RUNNING_AJAX_SPIDER",
      "A page took longer than expected to load.",
      null,
      "WARN",
    ),
    log(
      "log_p7",
      "2026-12-19T09:23:40.000Z",
      "IMPORTING_ALERTS",
      "5 alerts imported.",
    ),
    log("log_p8", "2026-12-19T09:24:00.000Z", "COMPLETED", "Scan completed."),
  ],
  scn_failed: [
    log("log_f1", "2026-12-18T16:40:00.000Z", "QUEUED", "Scan queued."),
    log(
      "log_f2",
      "2026-12-18T16:41:00.000Z",
      "RUNNING_SPIDER",
      "The target refused the connection three times in a row.",
      null,
      "ERROR",
    ),
  ],
};

const discovered = (
  id: string,
  path: string,
  source: string,
  data: Partial<DiscoveredUrl> = {},
): DiscoveredUrl => ({
  id,
  url: BASE + path,
  normalizedUrl: BASE + path,
  source,
  inScope: true,
  protectedRoute: false,
  createdAt: "2026-12-19T09:15:30.000Z",
  ...data,
});

/** By scan. Only the finished passive scan discovered something. */
export const DISCOVERED_URLS: Record<string, DiscoveredUrl[]> = {
  scn_passive: [
    discovered("url_1", "/", "SPIDER"),
    discovered("url_2", "/main.js", "SPIDER"),
    discovered("url_3", "/robots.txt", "SPIDER"),
    discovered("url_4", "/assets/public/favicon_js.ico", "SPIDER"),
    discovered("url_5", "/administration", "SPIDER", { inScope: false }),
    discovered("url_6", "/rest/products/search?q=", "AJAX_SPIDER"),
    discovered("url_7", "/rest/basket/1", "AJAX_SPIDER", {
      protectedRoute: true,
    }),
    discovered("url_8", "/rest/order-history", "AJAX_SPIDER", {
      protectedRoute: true,
    }),
  ],
};

export const ZAP_PLANS: ZapPlanSnapshot[] = [
  {
    id: "zpl_1",
    scanExecutionId: "scn_passive",
    format: "yaml",
    yaml: `env:
  contexts:
    - name: public-pages
      urls: ["${BASE}/"]
      excludePaths: ["${BASE}/administration.*"]
jobs:
  - type: passiveScan-config
    parameters: { maxAlertsPerRule: 10, scanOnlyInScope: true }
  - type: spider
    parameters: { maxDepth: 5, maxDuration: 10 }
  - type: passiveScan-wait
    parameters: { maxDuration: 10 }
`,
    checksumSha256: "sample",
    createdAt: "2026-12-19T09:10:10.000Z",
  },
];

const report = (
  data: Pick<Report, "id" | "title" | "scope" | "status"> & Partial<Report>,
): Report => ({
  progress: 100,
  currentPhase: null,
  statusMessage: null,
  errorCode: null,
  project: { id: "prj_storefront", name: "Storefront review" },
  scanId: null,
  finding: null,
  options: {
    includeHttpEvidence: true,
    includeReasoningTrace: false,
    includeAnalystHistory: true,
    generateExplanations: true,
    explanationBudget: 10,
  },
  coverage: {
    findingsIncluded: 1,
    explanationsReused: 1,
    explanationsGenerated: 0,
    explanationsSkipped: 0,
    skipReasons: {},
  },
  artifacts: [],
  requestedFormats: ["PDF", "DOCX"],
  requestedAt: "2026-12-19T15:00:00.000Z",
  startedAt: "2026-12-19T15:00:05.000Z",
  finishedAt: "2026-12-19T15:01:10.000Z",
  expiresAt: null,
  ...data,
});

export const REPORTS: Report[] = [
  report({
    id: "rpt_running",
    title: "Storefront review, December",
    scope: "PROJECT",
    status: "RENDERING",
    progress: 70,
    currentPhase: "RENDERING",
    statusMessage: "Laying out the document.",
    finishedAt: null,
  }),
  report({
    id: "rpt_scan",
    title: "Passive scan of OWASP Juice Shop",
    scope: "SCAN",
    status: "READY",
    scanId: "scn_passive",
    expiresAt: "2027-01-18T15:01:10.000Z",
    coverage: {
      findingsIncluded: 5,
      explanationsReused: 1,
      explanationsGenerated: 3,
      explanationsSkipped: 1,
      skipReasons: { BUDGET_EXHAUSTED: 1 },
    },
    artifacts: [
      {
        id: "art_1",
        format: "PDF",
        filename: "passive-scan.pdf",
        byteSize: 482_113,
        contentType: "application/pdf",
        renderedAt: "2026-12-19T15:01:00.000Z",
      },
      {
        id: "art_2",
        format: "DOCX",
        filename: "passive-scan.docx",
        byteSize: 96_402,
        contentType:
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        renderedAt: "2026-12-19T15:01:10.000Z",
      },
    ],
  }),
  report({
    id: "rpt_finding",
    title: "SQL Injection in the product search",
    scope: "FINDING",
    status: "FAILED",
    progress: 40,
    errorCode: "RENDER_FAILED",
    statusMessage: "The document could not be laid out.",
    finding: { id: "fnd_sql_injection", title: "SQL Injection" },
  }),
];
