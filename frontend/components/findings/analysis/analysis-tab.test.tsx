// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { AnalysisTab } from "@/components/findings/analysis/analysis-tab"
import { analysis, finding, proposal } from "@/components/findings/finding-fixtures"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { http } from "@/lib/api/http"
import type { Analyses, FindingReview } from "@/lib/api/models"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/findings/f1",
  useSearchParams: () => new URLSearchParams(),
}))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")
let analyses: Analyses
let reviews: FindingReview[]

const posted = () =>
  post.mock.calls as unknown as [string, { params: unknown; body?: unknown }][]
const tab = (role?: "ADMIN" | "PENTESTER" | "VIEWER") =>
  show(<AnalysisTab finding={finding} />, role)
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>("button", { name })

beforeAll(completeDom)
beforeEach(() => {
  reviews = []
  analyses = { category: "SECURITY_HEADERS", blocker: null, canEdit: true, items: [] }
  window.history.replaceState(null, "", "/findings/f1?tab=analysis")
  get.mockReset()
  get.mockImplementation((async (path: string) =>
    answer(path.endsWith("/reviews") ? { items: reviews } : analyses)) as never)
  post.mockReset()
  post.mockImplementation((async () => answer(analysis())) as never)
})
afterEach(cleanup)

it("starts an analysis, then follows it", async () => {
  tab()
  await screen.findByText("No analysis yet")
  post.mockImplementation((async () => {
    analyses = {
      ...analyses,
      items: [analysis({ status: "QUEUED", analysis: null })],
    }
    return answer(analyses.items[0])
  }) as never)
  fireEvent.click(button("Analyse this finding"))
  expect(await screen.findByText("Waiting for its turn")).toBeTruthy()
  expect(posted()).toEqual([
    ["/api/v1/findings/{findingId}/analyses", { params: { path: { findingId: "f1" } } }],
  ])
  // One at a time.
  expect(button("Analyse again").disabled).toBe(true)
})

it("shows a proposal that nobody can take for a decision", async () => {
  analyses.items = [analysis()]
  tab()
  const proposed = await screen.findByText("What the AI proposes")
  const panel = within(proposed.closest<HTMLElement>("[data-slot=card]")!)
  expect(panel.getByText("True positive")).toBeTruthy()
  expect(panel.getByText(/It is not a decision/)).toBeTruthy()
  expect(panel.getByText("HTTP/1.1 200 OK")).toBeTruthy()
  // Nothing is chosen for the person.
  expect(screen.getAllByRole("radio").every((one) => one.ariaChecked !== "true")).toBe(true)
  expect(screen.queryByText("What a person decided")).toBeNull()
  fireEvent.click(button("See the evidence E1"))
  expect(window.location.search).toBe("?tab=evidence&alert=a1")
})

it("shows what the model wrote as text, and runs none of it", async () => {
  const hostile = '<img src=x onerror="window.ran = true">'
  analyses.items = [
    analysis({
      analysis: proposal({
        justification: hostile,
        excerpts: [hostile],
        openQuestions: [hostile],
      }),
    }),
  ]
  const { container } = tab()
  expect(await screen.findAllByText(hostile)).toHaveLength(3)
  expect(container.querySelector("img")).toBeNull()
  expect("ran" in window).toBe(false)
})

it("saves the decision of a person after a confirmation", async () => {
  analyses.items = [analysis()]
  tab()
  await screen.findByText("Your decision")
  fireEvent.click(button("Save my decision"))
  expect(await screen.findByText("Choose one of them.")).toBeTruthy()

  fireEvent.click(screen.getByRole("radio", { name: "Inconclusive" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Why" }), {
    target: { value: "  To check by hand  " },
  })
  fireEvent.click(button("Save my decision"))
  const dialog = within(await screen.findByRole("alertdialog"))
  expect(dialog.getByText('Save "Inconclusive"?')).toBeTruthy()
  expect(post).not.toHaveBeenCalled()
  fireEvent.click(dialog.getByRole("button", { name: "Save my decision" }))
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1))
  expect(posted()[0]).toEqual([
    "/api/v1/findings/{findingId}/analyses/{id}/review",
    {
      params: { path: { findingId: "f1", id: "r1" } },
      body: { verdict: "INCONCLUSIVE", comment: "To check by hand" },
    },
  ])
})

it("keeps the form and says why a decision is refused", async () => {
  analyses.items = [analysis({ status: "COMPLETED" })]
  post.mockImplementation((async () =>
    refusal(409, "CONFLICT", "Somebody already decided about this analysis.")) as never)
  tab()
  fireEvent.click(await screen.findByRole("radio", { name: "True positive" }))
  fireEvent.click(button("Save my decision"))
  const dialog = within(await screen.findByRole("alertdialog"))
  fireEvent.click(dialog.getByRole("button", { name: "Save my decision" }))
  expect(await screen.findByText(/Somebody already decided/)).toBeTruthy()
  // It ended: there is nothing left to discard.
  expect(screen.queryByRole("button", { name: "Discard proposal" })).toBeNull()
})

it("keeps the proposal beside a decision that disagrees with it", async () => {
  analyses.items = [
    analysis({
      status: "COMPLETED",
      analysis: proposal({
        reviewStatus: "REVIEWED",
        reviewedVerdict: "FALSE_POSITIVE",
        reviewComment: "The proxy adds it.",
        reviewedBy: { id: "u2", name: "Grace", email: "grace@shop.test" },
        reviewedAt: "2026-12-26T11:00:00.000Z",
      }),
    }),
  ]
  tab()
  const decided = (await screen.findByText("What a person decided")).closest<HTMLElement>(
    "[data-slot=card]",
  )!
  expect(within(decided).getByText("False positive")).toBeTruthy()
  expect(within(decided).getByText(/^Grace, /)).toBeTruthy()
  expect(within(decided).getByText("The proxy adds it.")).toBeTruthy()
  expect(screen.getByText("True positive")).toBeTruthy()
  expect(screen.queryByText("Your decision")).toBeNull()
  expect(button("Analyse again").disabled).toBe(false)
})

it("stops an analysis once confirmed", async () => {
  analyses.items = [analysis({ status: "RUNNING", analysis: null })]
  tab()
  expect(await screen.findByText("Reading the evidence")).toBeTruthy()
  fireEvent.click(button("Stop"))
  fireEvent.click(await screen.findByRole("button", { name: "Stop analysis" }))
  await waitFor(() =>
    expect(posted()[0]).toEqual([
      "/api/v1/findings/{findingId}/analyses/{id}/cancel",
      { params: { path: { findingId: "f1", id: "r1" } } },
    ]),
  )
})

it("does not take a failure for a verdict", async () => {
  analyses.items = [
    analysis({ status: "FAILED", errorCode: "LLM_UNAVAILABLE", analysis: null }),
  ]
  tab()
  const alert = await screen.findByRole("alert")
  expect(alert.textContent).toMatch(/model cannot be reached/)
  expect(alert.textContent).toMatch(/says nothing about whether the finding is true/)
  expect(document.body.textContent).not.toMatch(/false positive/i)
})

it("goes back to an earlier analysis", async () => {
  analyses.items = [
    analysis({ status: "CANCELLED", analysis: null }),
    analysis({
      id: "r0",
      status: "COMPLETED",
      createdAt: "2026-12-25T10:00:00.000Z",
      analysis: proposal({ justification: "The earlier one." }),
    }),
  ]
  tab()
  expect(await screen.findByText("Nothing it did was kept.", { exact: false })).toBeTruthy()
  const [, earlier] = within(screen.getByRole("list")).getAllByRole("button")
  fireEvent.click(earlier)
  expect(screen.getByText("The earlier one.")).toBeTruthy()
})

it("says what stops an analysis, and only sends an administrator to the settings", async () => {
  analyses.blocker = "NO_MODEL"
  tab()
  expect(await screen.findByText("No model is ready to analyse")).toBeTruthy()
  expect(screen.getByText(/Ask an administrator/)).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Analyse this finding" })).toBeNull()
  cleanup()
  tab("ADMIN")
  const link = await screen.findByRole("link", { name: "Choose a model" })
  expect(link.getAttribute("href")).toBe("/ai?tab=profiles")
})

it("only lets a reader read", async () => {
  analyses = { ...analyses, canEdit: false, items: [analysis()] }
  tab("VIEWER")
  expect(await screen.findByText("Nobody decided yet")).toBeTruthy()
  expect(screen.queryByRole("radio")).toBeNull()
  expect(screen.queryByRole("button", { name: /Analyse|Save|Discard|Stop/ })).toBeNull()
})

const decided = (values: Partial<FindingReview> = {}): FindingReview => ({
  verdict: "FALSE_POSITIVE",
  comment: "Checked by hand.",
  reviewedBy: { id: "u2", name: "Grace", email: "grace@shop.test" },
  reviewedAt: "2026-12-26T11:00:00.000Z",
  analysisId: null,
  ...values,
})

it("lets a person decide about a finding that the agent does not support", async () => {
  analyses = { ...analyses, category: null, blocker: "NOT_SUPPORTED" }
  post.mockImplementation((async () => {
    reviews = [decided({ comment: null })]
    return answer({ items: reviews })
  }) as never)
  tab()
  fireEvent.click(await screen.findByRole("button", { name: "Decide myself" }))
  expect(screen.getAllByRole("radio").every((one) => one.ariaChecked !== "true")).toBe(true)
  fireEvent.click(screen.getByRole("radio", { name: "False positive" }))
  fireEvent.click(button("Save my decision"))
  const dialog = within(await screen.findByRole("alertdialog"))
  fireEvent.click(dialog.getByRole("button", { name: "Save my decision" }))
  expect(await screen.findByText("Decide again")).toBeTruthy()
  expect(screen.getByText(/^Grace, .* without the AI$/)).toBeTruthy()
  expect(posted()).toEqual([
    [
      "/api/v1/findings/{findingId}/reviews",
      {
        params: { path: { findingId: "f1" } },
        body: { verdict: "FALSE_POSITIVE", comment: null },
      },
    ],
  ])
})

it("keeps every decision, and offers one form at a time", async () => {
  reviews = [decided(), decided({ analysisId: "r0", reviewedAt: "2026-12-25T11:00:00.000Z" })]
  analyses.items = [analysis()]
  tab()
  expect(await screen.findByText(/after an AI analysis/)).toBeTruthy()
  // The proposal waits for its own answer.
  expect(screen.getByText("Your decision")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Decide myself" })).toBeNull()
})

it("does not let a reader decide without the AI", async () => {
  analyses = { ...analyses, canEdit: false, blocker: "NOT_SUPPORTED" }
  reviews = [decided()]
  tab("VIEWER")
  expect(await screen.findByText("Checked by hand.")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Decide myself" })).toBeNull()
})

it("still shows the analyses when the decisions cannot be read", async () => {
  analyses.items = [analysis()]
  get.mockImplementation((async (path: string) =>
    path.endsWith("/reviews")
      ? refusal(500, "INTERNAL_ERROR", "Something failed")
      : answer(analyses)) as never)
  tab()
  expect(await screen.findByText("What the AI proposes")).toBeTruthy()
  expect(await screen.findByText("Could not load this content")).toBeTruthy()
})

it("says that the budget is used up", async () => {
  analyses.blocker = "BUDGET_EXCEEDED"
  tab()
  expect(await screen.findByText("The AI budget is used up")).toBeTruthy()
})
