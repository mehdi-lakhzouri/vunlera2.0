// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { listed } from "@/components/findings/finding-fixtures"
import { FindingsOverview } from "@/components/findings/list/findings-overview"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { http } from "@/lib/api/http"
import type { AnalysisPreview, FindingItem } from "@/lib/api/models"

const address = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: address.push }),
  usePathname: () => "/findings",
  useSearchParams: () => new URLSearchParams(),
}))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")
const BATCH = "/api/v1/findings/analyses"
let findings: FindingItem[]
let preview: AnalysisPreview

const change = (id: string, values: Partial<FindingItem>) => {
  findings = findings.map((one) => (one.id === id ? { ...one, ...values } : one))
}
const posted = (path: string) =>
  (post.mock.calls as unknown as [string, unknown][])
    .filter(([called]) => called === path)
    .map(([, init]) => (init as { body: unknown }).body)

beforeAll(completeDom)
beforeEach(() => {
  sessionStorage.clear()
  window.history.replaceState(null, "", "/findings")
  address.push.mockClear()
  findings = [
    listed({ id: "f1", title: "First" }),
    listed({
      id: "f2",
      title: "Second",
      analysisState: "ANALYSED",
      analysisId: "r2",
      aiVerdict: "INCONCLUSIVE",
    }),
    listed({ id: "f3", title: "Third", analysisState: "NOT_SUPPORTED" }),
  ]
  preview = {
    blocker: null,
    ready: ["f1", "f2"],
    skipped: [{ findingId: "f3", reason: "NOT_SUPPORTED" }],
  }
  get.mockReset()
  get.mockImplementation((async (path: string, init: { params?: { query?: { ids?: string[] } } }) => {
    if (path !== "/api/v1/findings") {
      return answer({
        total: 3,
        severities: { high: 3, medium: 0, low: 0, informational: 0 },
        confidences: { falsePositive: 0, low: 0, medium: 3, high: 0, confirmed: 0 },
        new: 0,
        recurring: 3,
      })
    }
    const ids = init.params?.query?.ids
    return answer(ids ? findings.filter(({ id }) => ids.includes(id)) : findings, 3)
  }) as never)
  post.mockReset()
  post.mockImplementation((async (path: string) => {
    if (path === `${BATCH}/preview`) return answer(preview)
    if (path === `${BATCH}/cancel`) {
      change("f2", { analysisState: "ANALYSED" })
      return answer({ stopped: ["f2"] })
    }
    change("f1", { analysisState: "IN_PROGRESS", analysisId: "r1" })
    change("f2", { analysisState: "IN_PROGRESS" })
    return answer({ started: ["f1", "f2"], skipped: [] })
  }) as never)
})
afterEach(cleanup)

async function selectAll() {
  await screen.findByText("Third")
  fireEvent.click(screen.getByRole("checkbox", { name: "Select all rows of this page" }))
  fireEvent.click(screen.getByRole("button", { name: "Analyse 3 selected" }))
  return within(await screen.findByRole("dialog"))
}

it("tells what will not be analysed before it starts anything", async () => {
  show(<FindingsOverview />)
  const dialog = await selectAll()
  expect(await dialog.findByText("2 findings can be analysed")).toBeTruthy()
  expect(dialog.getByText(/1 of them again/)).toBeTruthy()
  expect(dialog.getByText("1 finding left out")).toBeTruthy()
  expect(dialog.getByText(/does not support this kind/)).toBeTruthy()
  expect(dialog.getByText("Third")).toBeTruthy()
  expect(dialog.getByText(/No scan starts/)).toBeTruthy()
  expect(posted(BATCH)).toEqual([])
})

it("starts a selection, follows it, and stops what is left", async () => {
  show(<FindingsOverview />)
  const dialog = await selectAll()
  fireEvent.click(await dialog.findByRole("button", { name: "Analyse 2" }))
  expect(await screen.findByText("0 of 2 analyses done")).toBeTruthy()
  // What the agent cannot analyse was not asked for.
  expect(posted(BATCH)).toEqual([{ findingIds: ["f1", "f2"] }])
  expect(screen.queryByRole("button", { name: /selected/ })).toBeNull()

  // Another visit of the page.
  cleanup()
  change("f1", { analysisState: "WAITING_FOR_REVIEW", aiVerdict: "TRUE_POSITIVE" })
  show(<FindingsOverview />)
  expect(await screen.findByText("1 of 2 analyses done")).toBeTruthy()
  expect(screen.getByText("Proposed: 1 true positive.")).toBeTruthy()

  fireEvent.click(screen.getByRole("button", { name: "Stop" }))
  fireEvent.click(await screen.findByRole("button", { name: "Stop the analyses" }))
  expect(await screen.findByText("1 analysis done")).toBeTruthy()
  expect(posted(`${BATCH}/cancel`)).toEqual([{ findingIds: ["f2"] }])

  fireEvent.click(screen.getByRole("button", { name: "Show those that wait for a person" }))
  await waitFor(() =>
    expect(window.location.search).toBe("?analysis=WAITING_FOR_REVIEW"),
  )
  fireEvent.click(screen.getByRole("button", { name: "Close" }))
  expect(screen.queryByText("1 analysis done")).toBeNull()
})

it("starts nothing when the budget is used up", async () => {
  preview = { ...preview, blocker: "BUDGET_EXCEEDED" }
  show(<FindingsOverview />)
  const dialog = await selectAll()
  expect(await dialog.findByText("The AI budget is used up")).toBeTruthy()
  expect(dialog.getByRole<HTMLButtonElement>("button", { name: "Analyse" }).disabled).toBe(true)
})

it("keeps the dialog when the start is refused", async () => {
  show(<FindingsOverview />)
  const dialog = await selectAll()
  const start = await dialog.findByRole("button", { name: "Analyse 2" })
  post.mockImplementation((async () =>
    refusal(409, "CONFLICT", "The AI budget is used up.")) as never)
  fireEvent.click(start)
  await waitFor(() => expect(posted(BATCH)).toHaveLength(1))
  await waitFor(() => expect((start as HTMLButtonElement).disabled).toBe(false))
  expect(screen.getByRole("dialog")).toBeTruthy()
  expect(sessionStorage.length).toBe(0)
})

const openMenu = async (title: string) => {
  const trigger = await screen.findByRole("button", { name: `Actions for ${title}` })
  fireEvent.keyDown(trigger, { key: "Enter" })
  return within(await screen.findByRole("menu"))
}

it("analyses one finding again from its row", async () => {
  show(<FindingsOverview />)
  const menu = await openMenu("Second")
  fireEvent.click(menu.getByRole("menuitem", { name: /Analyse again/ }))
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith("/api/v1/findings/{findingId}/analyses", {
      params: { path: { findingId: "f2" } },
    }),
  )
})

it("sends to a decision by hand what the agent does not support", async () => {
  show(<FindingsOverview />)
  const menu = await openMenu("Third")
  expect(menu.queryByRole("menuitem", { name: /Analyse/ })).toBeNull()
  fireEvent.click(menu.getByRole("menuitem", { name: /Decide myself/ }))
  expect(address.push).toHaveBeenCalledWith("/findings/f3?tab=analysis")
})

it("offers no analysis to a reader", async () => {
  show(<FindingsOverview />, "VIEWER")
  const menu = await openMenu("First")
  expect(menu.queryByRole("menuitem", { name: /Analyse|Decide/ })).toBeNull()
  expect(screen.queryByRole("checkbox")).toBeNull()
})
