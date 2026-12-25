// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { ScansOverview } from "@/components/scans/list/scans-overview"
import { listed, project, summary } from "@/components/scans/scan-fixtures"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { http } from "@/lib/api/http"
import type { ScanSearchItem } from "@/lib/api/models"

const address = vi.hoisted(() => ({ query: "", push: vi.fn() }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: address.push }),
  usePathname: () => "/scans",
  useSearchParams: () => new URLSearchParams(address.query),
}))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")

let scans: ScanSearchItem[]
let failure: never | undefined

type Query = Record<string, unknown> & { status?: string[] }
/** What the table asked for: the counts only want one scan. */
const asked = () =>
  (get.mock.calls as unknown as [string, { params?: { query?: Query } }][])
    .filter(([path]) => path === "/api/v1/scans")
    .map(([, init]) => init.params?.query ?? {})
    .filter(({ limit }) => limit !== 1)

beforeAll(completeDom)
beforeEach(() => {
  scans = [listed()]
  failure = undefined
  address.query = ""
  address.push.mockClear()
  post.mockReset()
  post.mockResolvedValue(answer(listed()))
  get.mockReset()
  get.mockImplementation((async (
    path: string,
    init?: { params?: { query?: Query } },
  ) => {
    if (path === "/api/v1/zap/summary") return answer({ available: true })
    if (path !== "/api/v1/scans") return answer(project)
    if (failure) return failure
    const { status, archived } = init?.params?.query ?? {}
    const found = scans.filter(
      (scan) =>
        !!scan.archivedAt === !!archived && (!status || status.includes(scan.status)),
    )
    return answer(found, found.length)
  }) as never)
})
afterEach(cleanup)

/** Once its rows are there. */
const table = async () => {
  await screen.findAllByRole("button", { name: /^Actions for/ })
  return screen.getByRole("table", { name: "Scans" })
}
const menuOf = (name: string) =>
  fireEvent.keyDown(screen.getByRole("button", { name: `Actions for ${name}` }), {
    key: "Enter",
  })
const items = async () =>
  (await screen.findAllByRole("menuitem")).map(({ textContent }) => textContent)

it("lists what each scan found, and who made it", async () => {
  show(<ScansOverview />)
  const row = within(await table()).getAllByRole("row")[1]
  for (const text of [
    "Nightly",
    "Baseline · Balanced",
    "Shop",
    "Audit",
    "Completed",
    "10 alerts",
    "12 resources",
    "3 min 05 s",
    "by Ada",
  ]) {
    expect(within(row).getByText(text), text).toBeTruthy()
  }
})

it("shows the figure of ZAP for the step, and none when there is none", async () => {
  scans = [
    listed({ status: "RUNNING", step: "TRADITIONAL_SPIDER", progress: 42 }),
    listed({ id: "s2", name: "Other", status: "QUEUED", step: null, summary: null }),
  ]
  show(<ScansOverview />)
  const bars = within(await table()).getAllByRole("progressbar")
  expect(bars.map((bar) => bar.getAttribute("aria-valuenow"))).toEqual(["42"])
  expect(screen.getAllByText("Waiting for its turn").length).toBeGreaterThan(0)
  // The results only exist at the end.
  expect(within(await table()).queryByText("10 alerts")).toBeNull()
  expect(screen.getByRole("link", { name: /^Watch/ })).toBeTruthy()
})

it("says that a completed scan left something out", async () => {
  scans = [listed({ summary: { ...summary, partial: true } })]
  show(<ScansOverview />)
  expect(await screen.findByText("Partly completed")).toBeTruthy()
  expect(screen.getByText("12 resources, partial")).toBeTruthy()
})

it("lets the API filter, sort and search", async () => {
  address.query = "status=failed&type=BASELINE&preset=FAST&project=p1&search=night"
  show(<ScansOverview />)
  await screen.findByText("No match")
  expect(asked().at(-1)).toMatchObject({
    status: ["FAILED", "TIMEOUT"],
    type: "BASELINE",
    preset: "FAST",
    projectId: "p1",
    search: "night",
    sortBy: "createdAt",
    sortOrder: "desc",
    page: 1,
  })
  fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
  await table()
  expect(asked().at(-1)).not.toHaveProperty("status")
  expect(asked().at(-1)?.projectId).toBeUndefined()
  fireEvent.click(screen.getByRole("button", { name: /^Run/ }))
  await waitFor(() => expect(asked().at(-1)?.sortBy).toBe("startedAt"))
})

it("filters with a press on a figure, and keeps it in the address", async () => {
  show(<ScansOverview />)
  await table()
  fireEvent.click(
    screen.getByRole("button", { name: "Only show: Failed or out of time" }),
  )
  await screen.findByText("No match")
  expect(window.location.search).toBe("?status=failed")
})

it("offers what the status allows, to those who may", async () => {
  scans = [
    listed({ name: "Draft", status: "DRAFT" }),
    listed({ id: "s2", name: "Ready", status: "READY" }),
    listed({ id: "s3", name: "Running", status: "RUNNING", step: "PREPARING" }),
    listed({ id: "s4", name: "Foreign", canEdit: false }),
  ]
  const expected = {
    Draft: ["Open", "Finish the draft", "Prepare a copy", "Archive"],
    Ready: ["Open", "Start scan", "Prepare a copy", "Archive"],
    Running: ["Open", "Stop scan", "Prepare a copy"],
    Foreign: ["Open"],
  }
  show(<ScansOverview />)
  await table()
  for (const [name, labels] of Object.entries(expected)) {
    menuOf(name)
    const found = await items()
    expect(
      found.map((text) => text?.slice(0, -1)),
      name,
    ).toEqual(labels)
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" })
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
  }
})

it("asks before it starts a scan, then opens it", async () => {
  scans = [listed({ status: "READY", summary: null })]
  show(<ScansOverview />)
  await table()
  menuOf("Nightly")
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Start scan/ }))
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(await screen.findByRole("button", { name: "Start scan" }))
  await waitFor(() =>
    expect(address.push).toHaveBeenCalledWith("/projects/p1/targets/t1/scans/s1"),
  )
})

it("asks to hold before an attack", async () => {
  scans = [listed({ status: "READY", type: "ACTIVE", summary: null })]
  show(<ScansOverview />)
  await table()
  menuOf("Nightly")
  fireEvent.click(await screen.findByRole("menuitem", { name: /^Start scan/ }))
  expect(await screen.findByText("Attack with Nightly?")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Start scan" })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Hold to start the attack" }))
  await waitFor(() => expect(address.push).toHaveBeenCalled())
})

it("tells an imported report from a scan that did not run", async () => {
  scans = [
    listed({
      importedAt: listed().createdAt,
      startedAt: null,
      durationSeconds: null,
      summary: { ...summary, resources: null },
    }),
  ]
  show(<ScansOverview />)
  const row = within(await table()).getAllByRole("row")[1]
  for (const text of ["Baseline · Imported", "In another ZAP", "from a report"]) {
    expect(within(row).getByText(text), text).toBeTruthy()
  }
  menuOf("Nightly")
  expect((await items()).join()).not.toContain("Prepare a copy")
})

it("invites to the first scan, except those who only read", async () => {
  scans = []
  const { unmount } = show(<ScansOverview />)
  expect(await screen.findByText("No scan yet")).toBeTruthy()
  expect(screen.getAllByRole("link", { name: "New scan" })).toHaveLength(2)
  unmount()
  show(<ScansOverview />, "VIEWER")
  expect(await screen.findByText("No scan yet")).toBeTruthy()
  expect(screen.queryByRole("link", { name: "New scan" })).toBeNull()
  expect(screen.queryByRole("button", { name: "Import a report" })).toBeNull()
})

it("says when the service of the scans does not answer", async () => {
  failure = refusal(503, "AI_SERVICE_UNAVAILABLE", "The AI service is not available.")
  show(<ScansOverview />)
  expect(await screen.findByText("The AI engine is not reachable")).toBeTruthy()
  expect(screen.queryByText("Could not load this content")).toBeNull()

  failure = undefined
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  await table()
})
