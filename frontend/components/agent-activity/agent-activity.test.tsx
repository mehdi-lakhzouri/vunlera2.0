// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { langsmithUrl, spanFacts } from "@/components/agent-activity/activity-meta"
import { ActivityPanel } from "@/components/agent-activity/activity-panel"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { http } from "@/lib/api/http"
import type {
  AgentActivity,
  AgentActivityDetail,
  AgentExecution,
  AgentSpan,
  AgentTracing,
} from "@/lib/api/models"

const run: AgentActivity = {
  id: "0b6cbb1c-6d0f-4c5c-9f0a-0f8f0a4f6f11",
  workflow: "DOCUMENT_REVIEW",
  workflowVersion: 2,
  status: "COMPLETED",
  errorCode: null,
  createdAt: "2026-12-29T10:00:00.000Z",
  finishedAt: "2026-12-29T10:00:09.000Z",
  executions: 1,
  questions: 0,
  durationMs: 8_400,
  calls: 2,
  totalTokens: 1_500,
  costUsd: 0,
  incomplete: false,
}
const span = (id: string, change: Partial<AgentSpan>): AgentSpan => ({
  id,
  parentId: null,
  kind: "STEP",
  name: "assess",
  status: "SUCCEEDED",
  errorCode: null,
  startedAt: "2026-12-29T10:00:00.000Z",
  durationMs: 120,
  details: {},
  truncated: false,
  calls: [],
  ...change,
})
const call = {
  model: "qwen3.5:4b",
  provider: "OLLAMA",
  attempt: 1,
  fallbackUsed: false,
  status: "SUCCEEDED",
  errorCode: null,
  inputTokens: 700,
  outputTokens: 50,
  costUsd: 0,
  latencyMs: 3_000,
} as const
const execution: AgentExecution = {
  id: "e1",
  attempt: 1,
  correlationId: "corr-1",
  status: "SUCCEEDED",
  errorCode: null,
  startedAt: "2026-12-29T10:00:00.000Z",
  endedAt: "2026-12-29T10:00:09.000Z",
  droppedSpans: 0,
  incomplete: false,
  exportStatus: null,
  exportError: null,
  exportUrl: null,
  spans: [
    span("s1", {}),
    span("s2", { parentId: "s1", kind: "MODEL", name: "FAST", calls: [call] }),
    span("s3", {
      kind: "TOOL",
      name: "finding.get",
      status: "FAILED",
      errorCode: "TOOL_NOT_ALLOWED",
      truncated: true,
    }),
  ],
}
const off: AgentTracing = {
  retentionDays: 30,
  langsmith: {
    enabled: false,
    project: null,
    region: null,
    environment: "development",
    waiting: 0,
    failed: 0,
    lastSentAt: null,
    lastError: null,
  },
}
const on = (change: Partial<AgentTracing["langsmith"]> = {}): AgentTracing => ({
  ...off,
  langsmith: { ...off.langsmith, enabled: true, project: "agent-runs", region: "eu", ...change },
})

const get = vi.spyOn(http, "GET")
const replies = (
  runs: AgentActivity[],
  detail: AgentActivityDetail = { activity: run, executions: [execution] },
  tracing: AgentTracing = off,
) =>
  get.mockImplementation((async (path: string) => {
    if (path.endsWith("/tracing")) return answer(tracing)
    return path.endsWith("/{id}") ? answer(detail) : answer(runs, runs.length)
  }) as never)
const openRun = async () =>
  fireEvent.click(await screen.findByRole("button", { name: "Document review" }))

beforeAll(completeDom)
beforeEach(() => {
  get.mockReset()
})
afterEach(cleanup)

it("lists the runs, and says that nothing is sent", async () => {
  replies([{ ...run, incomplete: true }])
  show(<ActivityPanel />, "ADMIN")
  expect(await screen.findByText("Completed")).toBeTruthy()
  expect(screen.getByText(/2 requests · 1.5K tokens/)).toBeTruthy()
  expect(screen.getByRole("img", { name: "Incomplete trace" })).toBeTruthy()
  expect(screen.getByText("Off")).toBeTruthy()
  expect(screen.getByText(/Nothing is sent/)).toBeTruthy()
  expect(screen.getByText(/kept for 30 days/)).toBeTruthy()
})

it("says when there is no run, and when they cannot be read", async () => {
  replies([])
  show(<ActivityPanel />, "ADMIN")
  expect(await screen.findByText("No agent run yet")).toBeTruthy()
  cleanup()
  get.mockImplementation((async () =>
    refusal(503, "AI_SERVICE_UNAVAILABLE", "The AI engine does not answer.")) as never)
  show(<ActivityPanel />, "ADMIN")
  expect((await screen.findAllByRole("button", { name: "Retry" })).length).toBeGreaterThan(0)
})

it("shows what a run did, each operation under its own", async () => {
  replies([run])
  show(<ActivityPanel />, "ADMIN")
  await openRun()
  const dialog = await screen.findByRole("dialog")
  const model = await within(dialog).findByText("Fast model")
  const step = within(dialog).getByText("Assess").closest("li")
  expect(step?.contains(model)).toBe(true)
  expect(step?.contains(within(dialog).getByText("finding.get"))).toBe(false)
  expect(within(dialog).getByText("qwen3.5:4b")).toBeTruthy()
  expect(within(dialog).getByText("Tool not allowed")).toBeTruthy()
  expect(within(dialog).getByText("Details cut")).toBeTruthy()
  expect(within(dialog).queryByText("Incomplete trace")).toBeNull()
  expect(within(dialog).queryByRole("link")).toBeNull()
})

it("tells what is missing from an execution", async () => {
  const lost = { ...execution, status: "FAILED", errorCode: "WORKER_LOST", spans: [] } as const
  const cut = { ...execution, id: "e2", droppedSpans: 3 }
  replies([run], { activity: run, executions: [{ ...lost, spans: [] }, cut] })
  show(<ActivityPanel />, "ADMIN")
  await openRun()
  expect(await screen.findByText("Execution 1 of 2")).toBeTruthy()
  expect(screen.getByText(/Its worker stopped/)).toBeTruthy()
  expect(screen.getByText("Nothing was recorded.")).toBeTruthy()
  expect(screen.getByText("3 operations could not be recorded.")).toBeTruthy()
})

it("opens LangSmith, and nothing else", async () => {
  const url = "https://eu.smith.langchain.com/o/a/projects/p/b/r/c"
  replies([run], { activity: run, executions: [{ ...execution, exportUrl: url }] })
  show(<ActivityPanel />, "ADMIN")
  await openRun()
  const link = await screen.findByRole("link", { name: "Open in LangSmith" })
  expect(link.getAttribute("href")).toBe(url)
  expect(link.getAttribute("rel")).toBe("noopener noreferrer")
  for (const other of [
    "javascript:alert(1)",
    "http://smith.langchain.com/o/a",
    "https://smith.langchain.com.evil.test/o/a",
    "https://smith.langchain.com@evil.test/",
    "not an address",
    null,
  ]) {
    expect(langsmithUrl(other)).toBeNull()
  }
})

it("says why the copies do not leave", async () => {
  replies([], undefined, on({ waiting: 2, failed: 1, lastError: "KEY_REFUSED" }))
  show(<ActivityPanel />, "ADMIN")
  expect(await screen.findByText("The last trace was not sent")).toBeTruthy()
  expect(screen.getByText(/refuses the key/)).toBeTruthy()
  expect(screen.getByText(/2 waiting, 1 given up/)).toBeTruthy()
  expect(screen.getByText(/EU, development/)).toBeTruthy()
  cleanup()
  replies([], undefined, on({ waiting: 2 }))
  show(<ActivityPanel />, "ADMIN")
  expect(await screen.findByText(/Is it started/)).toBeTruthy()
})

it("asks again while a run is going on", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  try {
    replies([{ ...run, status: "RUNNING" }])
    show(<ActivityPanel />, "ADMIN")
    await screen.findByText("Running")
    const lists = () => (get.mock.calls as unknown[][]).filter(([path]) => path === "/api/v1/agent-activity")
    expect(lists()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(5_100)
    await waitFor(() => expect(lists()).toHaveLength(2))
  } finally {
    vi.useRealTimers()
  }
})

it("never shows a detail that it does not know", () => {
  const facts = spanFacts(
    span("s", {
      kind: "TOOL",
      details: { results: 3, output_bytes: 2_048, arguments: "secret", sources: ["https://a.test"] },
    }),
  )
  expect(facts).toEqual(["3 results", "2.0 kB", "1 public source"])
})

it("says what an agent decided at a step", () => {
  const facts = (details: Record<string, unknown>) => spanFacts(span("s", { details }))
  expect(facts({ iteration: 1, decision: "CONTINUE", source: "EVIDENCE", tokens: 900 })).toEqual([
    "Reads next: Evidence",
  ])
  expect(facts({ decision: "COMPLETE", refused: "TOO_EARLY" })).toEqual([
    "Decision refused: Too early",
  ])
  expect(facts({ verdict: "TRUE_POSITIVE", termination: "CONCLUDED", thought: "secret" })).toEqual([
    "Proposal: True positive",
    "End: Concluded",
  ])
})
