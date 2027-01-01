// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { ScanPage } from "@/components/scans/detail/scan-page"
import {
  completed,
  options,
  project,
  scan as ready,
  summary,
  target,
} from "@/components/scans/scan-fixtures"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { http } from "@/lib/api/http"
import type { GlobalRole, Project, Scan, ScanAlert } from "@/lib/api/models"

const address = vi.hoisted(() => ({ query: "" }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/projects/p1/targets/t1/scans/s1",
  useSearchParams: () => new URLSearchParams(address.query),
}))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")

const alert: ScanAlert = {
  id: "a1",
  pluginId: 10038,
  alertRef: "10038-1",
  name: "Content Security Policy Header Not Set",
  risk: "MEDIUM",
  confidence: "HIGH",
  cweId: 693,
  wascId: 15,
  url: "https://shop.example.com/",
  method: "GET",
  param: null,
  attack: null,
  evidence: null,
  details: null,
  description: "The header is missing.",
  remediation: "Set the header.",
  referenceUrls: ["https://example.com/csp"],
  documentationUrl: "https://www.zaproxy.org/docs/alerts/10038-1/",
}

let scan: Scan
let alerts: ScanAlert[]
let shownProject: Project
let refused: never | undefined
const reads = () =>
  (get.mock.calls as unknown as [string][]).filter(([path]) =>
    path.endsWith("/scans/{id}"),
  ).length

beforeAll(completeDom)
beforeEach(() => {
  scan = completed
  alerts = [alert]
  shownProject = project
  refused = undefined
  address.query = ""
  post.mockReset()
  post.mockResolvedValue(answer(completed))
  get.mockReset()
  get.mockImplementation((async (path: string) => {
    if (path.endsWith("/scans/{id}")) return refused ?? answer(scan)
    if (path.endsWith("/scan-options")) return answer(options)
    if (path.endsWith("/members")) return answer([])
    if (path.endsWith("/alerts")) return answer(alerts)
    if (path.endsWith("/resources")) return answer([])
    if (path.endsWith("/site-tree")) {
      return answer([
        {
          name: "https://shop.example.com",
          path: "https://shop.example.com",
          resources: 12,
          hasChildren: false,
        },
      ])
    }
    return answer(path.includes("targets") ? target : shownProject)
  }) as never)
})
afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

const open = (role?: GlobalRole) =>
  show(<ScanPage projectId="p1" targetId="t1" id="s1" />, role)
const running = (values: Partial<Scan>): Scan => ({
  ...completed,
  status: "RUNNING",
  finishedAt: null,
  summary: { ...summary, resources: null, alerts: null },
  ...values,
})

it("sums up a completed scan, with who did what", async () => {
  open()
  expect(await screen.findByRole("heading", { name: "Nightly" })).toBeTruthy()
  expect(screen.getByText("Completed")).toBeTruthy()
  expect(screen.getByRole("button", { name: "Only show: High" })).toBeTruthy()
  expect(screen.getAllByText("Ada (you)")).toHaveLength(2)
  expect(screen.getByText("3 min 05 s")).toBeTruthy()
  expect(screen.queryByRole("button", { name: /Stop scan/ })).toBeNull()
})

it("tells what the agent started by itself, and what is left", async () => {
  const analysed = (analysis: NonNullable<Scan["summary"]>["analysis"]): Scan => ({
    ...completed,
    autoAnalysis: { maxFindings: 5 },
    summary: { ...summary, analysis },
  })
  scan = analysed({ started: 5, left: 12, blocker: null })
  open()
  expect(
    await screen.findByText("5 analyses started. 12 findings left to analyse."),
  ).toBeTruthy()
  expect(screen.getByText("At most 5 findings")).toBeTruthy()
  cleanup()

  scan = analysed({ started: 0, left: 2, blocker: "BUDGET_EXCEEDED" })
  open()
  expect(
    await screen.findByText("No analysis started. 2 findings left to analyse."),
  ).toBeTruthy()
  expect(screen.getByText("The AI budget is used up")).toBeTruthy()
  cleanup()

  // Nothing was asked for: nothing is said.
  scan = completed
  open()
  await screen.findByRole("heading", { name: "Nightly" })
  expect(screen.queryByText("AI analysis")).toBeNull()
})

it("waits a moment for the analyses that follow a scan", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  scan = {
    ...completed,
    finishedAt: new Date().toISOString(),
    autoAnalysis: { maxFindings: null },
  }
  open()
  expect(await screen.findByText("Starting the analyses…")).toBeTruthy()
  scan = { ...scan, summary: { ...summary, analysis: { started: 1, left: 0, blocker: null } } }
  await act(() => vi.advanceTimersByTimeAsync(2_500))
  expect(await screen.findByText("1 analysis started.")).toBeTruthy()
  const asked = reads()
  await act(() => vi.advanceTimersByTimeAsync(10_000))
  expect(reads()).toBe(asked)
})

it("follows a scan until it ends, then stops asking", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  scan = running({ step: "TRADITIONAL_SPIDER", progress: 42 })
  open()
  expect(await screen.findByText("42% of this step, as ZAP estimates it.")).toBeTruthy()
  const track = screen.getByRole("list", { name: "Progress of the scan" })
  expect(within(track).getAllByRole("listitem")[2].getAttribute("aria-current")).toBe(
    "step",
  )

  scan = running({ step: "PASSIVE_SCAN", progress: null })
  await act(() => vi.advanceTimersByTimeAsync(2_100))
  expect(await screen.findByText("ZAP gives no figure for this step.")).toBeTruthy()
  // No figure is made up.
  expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBeNull()

  scan = completed
  await act(() => vi.advanceTimersByTimeAsync(2_100))
  await waitFor(() => expect(screen.getByText("Completed")).toBeTruthy())
  const before = reads()
  await act(() => vi.advanceTimersByTimeAsync(10_000))
  expect(reads()).toBe(before)
})

it("keeps what it had, and says so, when the API stops answering", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  scan = running({ step: "CLIENT_SPIDER", progress: null })
  open()
  expect(await screen.findAllByText("Exploring with a browser")).toBeTruthy()
  refused = refusal(503, "AI_SERVICE_UNAVAILABLE", "The AI service is not available.")
  await act(() => vi.advanceTimersByTimeAsync(2_100))
  expect(
    await screen.findByText("This page cannot follow the scan right now"),
  ).toBeTruthy()
  expect(screen.getByRole("heading", { name: "Nightly" })).toBeTruthy()
})

it("asks before it stops, and does not offer it twice", async () => {
  scan = running({ step: "TRADITIONAL_SPIDER", progress: 10 })
  open()
  fireEvent.click(await screen.findByRole("button", { name: /Stop scan/ }))
  const dialog = await screen.findByRole("alertdialog")
  expect(post).not.toHaveBeenCalled()
  scan = running({ status: "CANCEL_REQUESTED", step: "COLLECTING" })
  fireEvent.click(within(dialog).getByRole("button", { name: "Stop scan" }))
  await waitFor(() => expect(post.mock.calls[0][0]).toMatch(/\/cancel$/))
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: /Stop scan/ })).toBeNull(),
  )
  expect(screen.getAllByText("Stopping").length).toBeGreaterThan(0)
})

it("explains a failure, and what is missing", async () => {
  scan = {
    ...completed,
    status: "FAILED",
    error: "STOP_NOT_CONFIRMED",
    summary: { ...summary, partial: true, warnings: ["RESULTS_NOT_COLLECTED"] },
  }
  open()
  expect(await screen.findByText("ZAP did not confirm that it stopped")).toBeTruthy()
  expect(screen.getByText("These results are not complete")).toBeTruthy()
  expect(screen.getByText("Failed")).toBeTruthy()
  expect(screen.queryByText("Completed")).toBeNull()
})

const attack = {
  requests: 1_250,
  rulesTotal: 40,
  rulesDone: 9,
  rulesSkipped: 1,
  currentRule: "SQL Injection",
}
const signIn = { signedIn: true, reason: null, checkedAt: ready.createdAt, signIns: 2 }

it("follows an attack, and whether ZAP is still signed in", async () => {
  scan = running({
    type: "ACTIVE",
    step: "ACTIVE_SCAN",
    progress: 25,
    summary: { ...summary, resources: null, alerts: null, attack, signIn },
  })
  open()
  expect(await screen.findByText("Attacking the application")).toBeTruthy()
  expect(screen.getByText("10 of 40 rules")).toBeTruthy()
  expect(screen.getByText("Now: SQL Injection")).toBeTruthy()
  expect(screen.getByText("1,250 requests sent by the attack")).toBeTruthy()
  expect(screen.getByText("Signed in")).toBeTruthy()
  expect(screen.getByText(/ZAP signed in 2 times/)).toBeTruthy()
})

it("says that the session was lost, and keeps what was found", async () => {
  scan = {
    ...completed,
    type: "FULL",
    status: "FAILED",
    error: "SESSION_LOST",
    summary: {
      ...summary,
      partial: true,
      signIn: { ...signIn, signedIn: false, reason: "LOGIN_FAILED" },
      attack,
    },
  }
  open()
  expect(await screen.findByText(/^The session was lost/)).toBeTruthy()
  expect(screen.getByText("The proof was not found after signing in")).toBeTruthy()
  expect(screen.getByText("Different addresses kept")).toBeTruthy()
  expect(screen.getByText("Stopped during: SQL Injection")).toBeTruthy()
  expect(screen.getByText(/ZAP tried to sign in 2 times/)).toBeTruthy()
})

const rule = {
  pluginId: 40018,
  name: "SQL Injection",
  host: "https://shop.example.com",
  state: "COMPLETED",
  reason: null,
  requests: 120,
  alerts: 2,
  seconds: 65,
} as const

it("tells which rules of the attack were not tested", async () => {
  address.query = "tab=rules"
  scan = {
    ...completed,
    type: "FULL",
    attackRules: [
      rule,
      {
        ...rule,
        pluginId: 40012,
        name: "Cross Site Scripting",
        state: "SKIPPED",
        reason: "Skipped, exceeded the maximum time",
      },
      { ...rule, pluginId: 6, name: "Path Traversal", state: "NOT_STARTED" },
    ],
  }
  open()
  const table = await screen.findByRole("table", { name: "Rules of the attack" })
  const names = () =>
    within(table)
      .getAllByRole("rowheader")
      .map(({ textContent }) => textContent)
  // Those to know about come first.
  expect(names()).toEqual([
    "Cross Site Scripting40012",
    "Path Traversal6",
    "SQL Injection40018",
  ])
  expect(within(table).getByText("Skipped, exceeded the maximum time")).toBeTruthy()
  fireEvent.click(screen.getByRole("radio", { name: /^Not fully tested/ }))
  expect(names()).toHaveLength(2)
})

it("tells the calls that the attack asked for, without a conclusion from none", async () => {
  const callbacks = { service: "PRIVATE", sent: 12, received: 0 } as const
  scan = { ...completed, type: "FULL", summary: { ...summary, attack, callbacks } }
  open()
  expect(await screen.findByText(/12 attacks asked for a call, and none arrived/)).toBeTruthy()
  expect(screen.getByText(/It proves nothing/)).toBeTruthy()
})

it("does not invent the rules of a scan that did not record them", async () => {
  address.query = "tab=rules"
  scan = { ...completed, type: "FULL", attackRules: null, summary: { ...summary, attack } }
  open()
  expect(await screen.findByText("Not recorded")).toBeTruthy()
})

it("shows an imported report as such, without what it does not tell", async () => {
  scan = {
    ...completed,
    type: "ACTIVE",
    importedAt: ready.createdAt,
    startedAt: null,
    durationSeconds: null,
    effectiveConfiguration: null,
    summary: { ...summary, resources: null, messages: null },
  }
  open()
  expect(await screen.findByText("Where it comes from")).toBeTruthy()
  expect(screen.getByText("Imported by")).toBeTruthy()
  expect(screen.queryByText("What it will do")).toBeNull()
  expect(screen.queryByText("Different addresses kept")).toBeNull()
  expect(
    screen.getAllByRole("tab").map(({ textContent }) => textContent?.trim()),
  ).toEqual(["Overview", "ZAP alerts 10", "Activity"])
  fireEvent.keyDown(screen.getByRole("button", { name: "Manage" }), {
    key: "Enter",
  })
  const items = await screen.findAllByRole("menuitem")
  expect(items.map(({ textContent }) => textContent)).toEqual(["ArchiveA"])
})

it("shows no empty figure when a scan failed before anything", async () => {
  scan = {
    ...completed,
    status: "FAILED",
    error: "ZAP_ERROR",
    summary: {
      resources: null,
      messages: null,
      alerts: null,
      pendingAnalysis: null,
      signIn: null,
      apiImport: null,
      attack: null,
      callbacks: null,
      analysis: null,
      retries: 0,
      partial: false,
      warnings: [],
    },
  }
  open()
  expect(await screen.findByText("ZAP refused or failed an operation")).toBeTruthy()
  expect(screen.queryByText("Different addresses kept")).toBeNull()
})

it("tells what was called of an API, and why it was not", async () => {
  const apiImport = {
    format: "OPENAPI",
    address: null,
    descriptionId: "f1",
    allowWrites: false,
  } as const
  const counts = { operations: 12, leftOut: 3, requests: 15, problem: null }
  scan = { ...completed, apiImport, summary: { ...summary, apiImport: counts } }
  open()
  expect(await screen.findByText(/^OpenAPI, from a file, reads only/)).toBeTruthy()
  expect(
    screen.getByText("12 operations given to ZAP, 3 left out, 15 requests"),
  ).toBeTruthy()
  cleanup()

  const problem = "ZAP does not accept files."
  scan = {
    ...completed,
    status: "FAILED",
    error: "API_IMPORT_FAILED",
    apiImport,
    summary: { ...summary, apiImport: { ...counts, requests: 0, problem } },
  }
  open()
  expect(await screen.findByText("ZAP could not call the API")).toBeTruthy()
  expect(screen.getByText(/^ZAP does not accept files\. Correct this/)).toBeTruthy()
})

it("says how much was not analysed when a scan is stopped", async () => {
  scan = {
    ...completed,
    status: "CANCELLED",
    summary: { ...summary, partial: true, pendingAnalysis: 1200, warnings: [] },
  }
  open()
  expect(await screen.findByText("1,200 answers were not analysed.")).toBeTruthy()
  expect(screen.getByText("These results are not complete")).toBeTruthy()
})

it("does not say that ZAP found nothing while it still looks", async () => {
  const none = { high: 0, medium: 0, low: 0, informational: 0 }
  address.query = "tab=alerts"
  scan = running({
    step: "CLIENT_SPIDER",
    summary: { ...summary, resources: null, alerts: none },
  })
  open()
  expect(await screen.findByText("Not collected yet")).toBeTruthy()
  expect(screen.getByRole("tab", { name: "ZAP alerts" })).toBeTruthy()
  expect(screen.getByText("ZAP alerts so far")).toBeTruthy()
})

it("warns about a long wait in the queue", async () => {
  scan = {
    ...ready,
    status: "QUEUED",
    queuedAt: new Date(Date.now() - 60_000).toISOString(),
  }
  open()
  expect(await screen.findByText("It has waited longer than usual")).toBeTruthy()
})

it("shows the alerts of ZAP as such, without a verdict", async () => {
  address.query = "tab=alerts&risk=MEDIUM"
  open()
  fireEvent.click(await screen.findByRole("button", { name: alert.name }))
  const sheet = await screen.findByRole("dialog")
  expect(
    within(sheet).getByText("Reported by ZAP. Nobody has confirmed it."),
  ).toBeTruthy()
  expect(within(sheet).getByText("The header is missing.")).toBeTruthy()
  expect(
    within(sheet)
      .getByRole("link", { name: /Rule 10038-1/ })
      .getAttribute("href"),
  ).toBe("/zap?tab=rules&search=10038-1")
  expect(within(sheet).getByRole("link", { name: "CWE-693" })).toBeTruthy()
  expect(within(sheet).queryByText(/true positive|false positive|verified/i)).toBeNull()

  const [, query] = (
    get.mock.calls as unknown as [string, { params: { query: object } }][]
  ).find(([path]) => path.endsWith("/alerts"))!
  expect(query.params.query).toMatchObject({ risk: "MEDIUM", page: 1, limit: 25 })
})

it("shows what ZAP sent to prove a weakness", async () => {
  address.query = "tab=alerts"
  scan = { ...completed, type: "ACTIVE" }
  alerts = [{ ...alert, param: "q", attack: "' OR '1'='1" }]
  open()
  fireEvent.click(await screen.findByRole("button", { name: alert.name }))
  const sheet = await screen.findByRole("dialog")
  expect(within(sheet).getByText("What ZAP sent")).toBeTruthy()
  expect(within(sheet).getByText("' OR '1'='1")).toBeTruthy()
})

it("says why there is nothing, which is not always the same", async () => {
  address.query = "tab=alerts"
  scan = { ...completed, type: "DISCOVERY", summary: { ...summary, alerts: null } }
  const first = open()
  expect(await screen.findByText("A discovery reports no alert")).toBeTruthy()
  first.unmount()
  scan = ready
  const second = open()
  expect(await screen.findByText("Not run yet")).toBeTruthy()
  second.unmount()
  scan = {
    ...completed,
    status: "FAILED",
    error: "ZAP_ERROR",
    summary: { ...summary, alerts: null },
  }
  open()
  expect(await screen.findByText("Nothing was analysed")).toBeTruthy()
})

it("shows the configuration that was validated", async () => {
  address.query = "tab=configuration"
  open()
  expect(await screen.findByText("Validation")).toBeTruthy()
  expect(screen.getByText("2.17.1")).toBeTruthy()
  expect(screen.getByText("a".repeat(64))).toBeTruthy()
  expect(screen.getByText("Always on")).toBeTruthy()
  expect(screen.getByText("Revision 3")).toBeTruthy()
})

it("offers nothing to change to a reader", async () => {
  shownProject = { ...project, memberRole: "VIEWER" }
  scan = ready
  open()
  expect(await screen.findByRole("heading", { name: "Nightly" })).toBeTruthy()
  expect(screen.queryByRole("button", { name: /Manage|Start/ })).toBeNull()
})

it("does not tell a missing scan from a forbidden one", async () => {
  refused = refusal(404, "NOT_FOUND", "Scan not found.")
  open()
  expect(await screen.findByText("Scan not found")).toBeTruthy()
})
