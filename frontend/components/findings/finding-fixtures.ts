import type {
  Analysis,
  AnalysisProposal,
  Finding,
  FindingEvidence,
  FindingExchange,
  FindingItem,
} from "@/lib/api/models"

/* For the tests of the findings. Nothing of it comes from a real scan. */

const item: FindingItem = {
  id: "f1",
  projectId: "p1",
  targetId: "t1",
  source: "ZAP",
  pluginId: 90001,
  alertRef: "90001-1",
  title: "Header missing",
  severity: "HIGH",
  confidence: "MEDIUM",
  cweId: 693,
  wascId: 15,
  url: "https://shop.test/cart",
  siteWide: false,
  method: "GET",
  param: "q",
  firstSeenAt: "2026-12-20T10:00:00.000Z",
  lastSeenAt: "2026-12-25T10:00:00.000Z",
  reviewState: "UNREVIEWED",
  tracking: "RECURRING",
  occurrenceCount: 12,
  scanCount: 3,
  resourceCount: 4,
  projectName: "Audit",
  targetName: "Shop",
  analysisState: "NOT_ANALYSED",
  analysisId: null,
  aiVerdict: null,
}

export const listed = (values: Partial<FindingItem> = {}): FindingItem => ({
  ...item,
  ...values,
})

export const finding: Finding = {
  ...item,
  description: "A header is not there.",
  remediation: "Send the header.",
  referenceUrls: ["https://docs.test/header"],
  documentationUrl: null,
}

export const exchange: FindingExchange = {
  kind: "OBSERVED",
  requestHead: "GET /cart HTTP/1.1\r\nCookie: ***",
  requestBody: null,
  statusCode: 200,
  responseHead: "HTTP/1.1 200 OK\r\nContent-Type: text/html",
  responseBody: '<img src=x onerror="window.ran = true"><b>needle</b>',
  responseLength: 9000,
  truncated: true,
  sentAt: "2026-12-25T09:00:00.000Z",
  durationMs: 42,
  sha256: "a".repeat(64),
  intact: true,
}

export const evidence = (values: Partial<FindingEvidence> = {}): FindingEvidence => ({
  alertId: "a1",
  scan: {
    id: "s1",
    name: "Nightly",
    type: "BASELINE",
    status: "COMPLETED",
    partial: false,
    imported: false,
  },
  seenAt: "2026-12-25T10:00:00.000Z",
  title: "Header missing",
  severity: "HIGH",
  confidence: "MEDIUM",
  url: "https://shop.test/cart",
  method: "GET",
  param: "q",
  completeness: "COMPLETE",
  attack: null,
  evidence: "needle",
  details: null,
  exchanges: [exchange],
  ...values,
})

export const proposal = (values: Partial<AnalysisProposal> = {}): AnalysisProposal => ({
  category: "SECURITY_HEADERS",
  proposedVerdict: "TRUE_POSITIVE",
  termination: "CONCLUDED",
  justification: "The answer of E1 has no such header.",
  excerpts: ["HTTP/1.1 200 OK"],
  supporting: [{ reference: "E1", alertId: "a1", exchangeRead: true }],
  contradicting: [],
  knowledge: [],
  openQuestions: [],
  consulted: [{ source: "EVIDENCE", reference: null, found: 3, total: 12, failed: false }],
  limitations: [],
  versions: {
    workflowVersion: 1,
    promptVersion: 1,
    skill: { name: "security-headers-review", version: "1.0.0" },
    models: ["OLLAMA/test-model"],
  },
  reviewStatus: "PENDING",
  reviewedVerdict: null,
  reviewComment: null,
  reviewedBy: null,
  reviewedAt: null,
  createdAt: "2026-12-26T10:01:00.000Z",
  ...values,
})

export const analysis = (values: Partial<Analysis> = {}): Analysis => ({
  id: "r1",
  findingId: "f1",
  status: "WAITING_FOR_REVIEW",
  errorCode: null,
  requestedBy: { id: "u1", name: "Ada", email: "ada@shop.test" },
  createdAt: "2026-12-26T10:00:00.000Z",
  startedAt: "2026-12-26T10:00:01.000Z",
  finishedAt: null,
  analysis: proposal(),
  ...values,
})
