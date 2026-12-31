// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { Dashboard } from "@/components/dashboard/dashboard"
// The dashboard loads its charts later: here first, so that no test waits for them.
import "@/components/dashboard/risk-trend"
import "@/components/findings/list/severity-chart"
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

const counted = (high: number, total: number) => ({
  total,
  severities: { high, medium: 0, low: total - high, informational: 0 },
  confidences: { falsePositive: 0, low: 0, medium: total, high: 0, confirmed: 0 },
  new: total,
  recurring: 0,
})

const statsAsked = () =>
  (get.mock.calls as unknown as [string, { params: { query: Record<string, string> } }][])
    .filter(([path]) => path === "/api/v1/findings/stats")
    .map(([, init]) => init.params.query)

let unreadable: string | undefined
const REFUSED = () => ({
  error: { data: null, meta: {}, error: { code: "FORBIDDEN", message: "No" } },
  response: new Response(null, { status: 403 }),
})

beforeEach(() => {
  get.mockClear()
  ANSWERS["/api/v1/findings/stats"] = counted(7, 11)
  unreadable = undefined
  get.mockImplementation((async (path: string) =>
    path === unreadable
      ? REFUSED()
      : {
          data: {
            data: ANSWERS[path],
            meta: { pagination: { page: 1, limit: 5, total: 4, totalPages: 1 } },
            error: null,
          },
          response: new Response(),
        }) as never)
})
afterEach(cleanup)

function open(role: GlobalRole) {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, {
    userId: "u1",
    role,
    mfaStatus: "satisfied",
  } as CurrentUser)
  render(
    <QueryClientProvider client={client}>
      <Dashboard />
    </QueryClientProvider>,
  )
}

it("shows no risk when there is no finding, and does not call it safe", async () => {
  ANSWERS["/api/v1/findings/stats"] = counted(0, 0)
  open("ADMIN")
  expect(await screen.findByText("Audit")).toBeTruthy()
  // 4 completed, 4 failed and 4 stopped.
  expect(await screen.findByText("33% completed")).toBeTruthy()
  expect(await screen.findByText("No finding")).toBeTruthy()
  expect(await screen.findByText("No finding yet.")).toBeTruthy()
  expect(await screen.findByText("No new finding in six months.")).toBeTruthy()
  expect(screen.queryByText(/clear|safe/i)).toBeNull()
  expect(
    screen.getByRole("link", { name: "Start Scan" }).getAttribute("href"),
  ).toBe("/scans/new")
  expect(await screen.findByText("Scanner attention required")).toBeTruthy()
})

it("hides the errors of ZAP from the other roles", async () => {
  open("PENTESTER")
  expect(await screen.findByText("Ready to use")).toBeTruthy()
  expect(get.mock.calls.map((call: unknown[]) => call[0])).not.toContain("/api/v1/zap/status")
})

it("offers no scan to those who only read", async () => {
  open("VIEWER")
  expect(await screen.findByText("Audit")).toBeTruthy()
  expect(screen.queryByRole("link", { name: "Start Scan" })).toBeNull()
})

it("shows the findings of the API, as ZAP rated them", async () => {
  open("ADMIN")
  const high = screen.getByRole("link", { name: "High Severity" })
  expect(high.getAttribute("href")).toBe("/findings?severity=HIGH")
  // The ring, with the share of each severity: 7 and 4 of 11.
  expect(await screen.findByText("63.6%")).toBeTruthy()
  expect(screen.getByText("36.4%")).toBeTruthy()
  // The total: in the figure "To Review", and in the ring.
  expect(screen.getAllByText("11")).toHaveLength(2)
  // The badge of the project says the worst.
  expect(await screen.findByText("Audit")).toBeTruthy()
  expect((await screen.findAllByText("High")).length).toBeGreaterThan(0)
  expect(screen.queryByText(/critical/i)).toBeNull()

  expect(statsAsked()).toContainEqual({ projectId: "p1" })
  // Six months that follow each other, without a gap nor an overlap.
  const months = statsAsked().filter(({ firstSeenFrom }) => firstSeenFrom)
  expect(months).toHaveLength(6)
  months.slice(1).forEach(({ firstSeenFrom }, index) =>
    expect(Date.parse(firstSeenFrom) - Date.parse(months[index].firstSeenTo)).toBe(1),
  )
})

it("says it when the findings cannot be read, and shows no zero", async () => {
  unreadable = "/api/v1/findings/stats"
  open("VIEWER")
  expect(await screen.findByText("Audit")).toBeTruthy()
  expect((await screen.findAllByRole("button", { name: "Retry" })).length).toBe(2)
  // The high ones, and those to review.
  expect(screen.getAllByText("—")).toHaveLength(2)
  expect(screen.queryByText("No finding")).toBeNull()
})

it("lists the latest scans and the activity", async () => {
  open("ADMIN")
  const tab = (name: string) =>
    fireEvent.mouseDown(screen.getByRole("tab", { name }))
  tab("Recent Scans")
  expect(await screen.findByText("Audit / Shop · Baseline")).toBeTruthy()
  expect(screen.getByText("3 alerts")).toBeTruthy()
  expect(screen.getByText("1 min 05 s")).toBeTruthy()
  tab("Activity")
  expect(await screen.findByText("To Audit")).toBeTruthy()
})
