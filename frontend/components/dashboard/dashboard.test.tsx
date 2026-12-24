// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { Dashboard } from "@/components/dashboard/dashboard"
import type { ScanStats } from "@/components/dashboard/scan-stats"
import { meQuery } from "@/lib/api/account"
import { http } from "@/lib/api/http"
import type { CurrentUser, GlobalRole } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

const NOW = new Date().toISOString()
const get = vi.spyOn(http, "GET")

const ANSWERS: Record<string, unknown> = {
  "/api/v1/projects": [{ id: "p1", name: "Audit", updatedAt: NOW }],
  "/api/v1/notifications": [
    { id: "n1", title: "Added", message: "To Audit", readAt: null, createdAt: NOW },
  ],
  "/api/v1/zap/status": {
    status: "TIMEOUT",
    latencyMs: null,
    lastCheckedAt: NOW,
    version: "2.17.1",
  },
  "/api/v1/zap/summary": { available: true, version: "2.17.1", capabilities: [] },
}

const scans: ScanStats = {
  runningScans: 2,
  criticalFindings: 7,
  findingsToReview: 11,
  completedScans30d: 13,
  riskTrend: [
    { month: "Dec", CRITICAL: 7, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
  ],
  findingsBySeverity: { CRITICAL: 7, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
  outcomes: { completed: 13, failed: 1, cancelled: 1, successRate: 87 },
  recentScans: [
    {
      id: "s1",
      project: "Audit",
      target: "Shop",
      profile: "Passive",
      status: "RUNNING_SPIDER",
      progress: 40,
      findings: 3,
      startedAt: NOW,
    },
  ],
  pendingApprovals: [],
  coverage: {
    percentage: 50,
    scannedTargets30d: 1,
    activeTargets: 2,
    totalTargets: 3,
    healthyTargets: 2,
  },
  projectRisks: { p1: "CRITICAL" },
}

beforeEach(() => {
  get.mockClear()
  get.mockImplementation((async (path: string) => ({
    data: {
      data: ANSWERS[path],
      meta: { pagination: { page: 1, limit: 5, total: 4, totalPages: 1 } },
      error: null,
    },
    response: new Response(),
  })) as never)
})
afterEach(cleanup)

function open(role: GlobalRole, stats: ScanStats | null) {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, {
    userId: "u1",
    role,
    mfaStatus: "satisfied",
  } as CurrentUser)
  render(
    <QueryClientProvider client={client}>
      <Dashboard scans={stats} />
    </QueryClientProvider>,
  )
}

it("shows what is known, and invents nothing about the scans", async () => {
  open("ADMIN", null)
  expect(await screen.findByText("Audit")).toBeTruthy()
  expect(screen.getByText("4")).toBeTruthy()
  expect(screen.getByText("NOT SCANNED")).toBeTruthy()
  expect(screen.getByText("— success rate")).toBeTruthy()
  expect(screen.queryByText("0")).toBeNull()

  // The screens of the scans only hold sample data: nothing leads there.
  expect(screen.queryByRole("link", { name: "Critical Findings" })).toBeNull()
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Start Scan" }).disabled,
  ).toBe(true)
  expect(await screen.findByText("Scanner attention required")).toBeTruthy()
})

it("hides the errors of ZAP from the other roles", async () => {
  open("PENTESTER", null)
  expect(await screen.findByText("Ready to use")).toBeTruthy()
  expect(get.mock.calls.map((call: unknown[]) => call[0])).not.toContain("/api/v1/zap/status")
})

it("fills every part once there are scans", async () => {
  open("ADMIN", scans)
  expect(await screen.findByText("CRITICAL")).toBeTruthy()
  expect(screen.getByRole("link", { name: "Critical Findings" })).toBeTruthy()
  expect(screen.getByText("87% success rate")).toBeTruthy()
  expect(screen.getByText("1 of 2 active targets")).toBeTruthy()

  const tab = (name: string) =>
    fireEvent.mouseDown(screen.getByRole("tab", { name }))
  tab("Recent Scans")
  expect(await screen.findByText("Shop · Passive · 3 findings")).toBeTruthy()
  tab("Pending Approvals")
  expect(await screen.findByText("No pending approval.")).toBeTruthy()
  tab("Activity")
  expect(await screen.findByText("To Audit")).toBeTruthy()
})
