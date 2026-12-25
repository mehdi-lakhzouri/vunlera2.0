import type { Report } from "@/lib/scanning/types";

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
