// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { Dashboard } from "@/components/dashboard/dashboard"
import type { FindingStats } from "@/components/dashboard/finding-stats"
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
  "/api/v1/scans": [
    {
      id: "s1",
      projectId: "p1",
      targetId: "t1",
      projectName: "Audit",
      targetName: "Shop",
      name: "Nightly",
      type: "BASELINE",
      preset: "FAST",
      status: "COMPLETED",
      error: null,
      progress: null,
      step: null,
      startedAt: NOW,
      durationSeconds: 65,
      summary: {
        resources: 12,
        messages: 40,
        alerts: { high: 0, medium: 1, low: 2, informational: 0 },
        partial: false,
        warnings: [],
      },
    },
  ],
  "/api/v1/zap/summary": { available: true, version: "2.17.1", capabilities: [] },
}

const findings: FindingStats = {
  criticalFindings: 7,
  findingsToReview: 11,
  riskTrend: [
    { month: "Dec", CRITICAL: 7, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
  ],
  findingsBySeverity: { CRITICAL: 7, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 },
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

function open(role: GlobalRole, stats: FindingStats | null) {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, {
    userId: "u1",
    role,
    mfaStatus: "satisfied",
  } as CurrentUser)
  render(
    <QueryClientProvider client={client}>
      <Dashboard findings={stats} />
    </QueryClientProvider>,
  )
}

it("shows what is known, and invents nothing about the findings", async () => {
  open("ADMIN", null)
  expect(await screen.findByText("Audit")).toBeTruthy()
  // 4 completed, 4 failed and 4 stopped.
  expect(await screen.findByText("33% completed")).toBeTruthy()
  expect(screen.queryByText("0")).toBeNull()
  expect(screen.queryByText("CLEAR")).toBeNull()

  // The screens of the findings only hold sample data: nothing leads there.
  expect(screen.queryByRole("link", { name: "Critical Findings" })).toBeNull()
  expect(
    screen.getByRole("link", { name: "Start Scan" }).getAttribute("href"),
  ).toBe("/scans/new")
  expect(await screen.findByText("Scanner attention required")).toBeTruthy()
})

it("hides the errors of ZAP from the other roles", async () => {
  open("PENTESTER", null)
  expect(await screen.findByText("Ready to use")).toBeTruthy()
  expect(get.mock.calls.map((call: unknown[]) => call[0])).not.toContain("/api/v1/zap/status")
})

it("offers no scan to those who only read", async () => {
  open("VIEWER", null)
  expect(await screen.findByText("Audit")).toBeTruthy()
  expect(screen.queryByRole("link", { name: "Start Scan" })).toBeNull()
})

it("fills every part once there are findings", async () => {
  open("ADMIN", findings)
  expect(await screen.findByText("CRITICAL")).toBeTruthy()
  expect(screen.getByRole("link", { name: "Critical Findings" })).toBeTruthy()
  expect(screen.getByText("1 of 2 active targets")).toBeTruthy()

  const tab = (name: string) =>
    fireEvent.mouseDown(screen.getByRole("tab", { name }))
  tab("Recent Scans")
  expect(await screen.findByText("Audit / Shop · Baseline")).toBeTruthy()
  expect(screen.getByText("3 alerts")).toBeTruthy()
  expect(screen.getByText("1 min 05 s")).toBeTruthy()
  tab("Pending Approvals")
  expect(await screen.findByText("No pending approval.")).toBeTruthy()
  tab("Activity")
  expect(await screen.findByText("To Audit")).toBeTruthy()
})
