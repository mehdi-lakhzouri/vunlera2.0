// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { FindingPage } from "@/components/findings/detail/finding-page"
import { evidence, exchange, finding } from "@/components/findings/finding-fixtures"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { http } from "@/lib/api/http"
import type { FindingEvidence } from "@/lib/api/models"

const address = vi.hoisted(() => ({ query: "" }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/findings/f1",
  useSearchParams: () => new URLSearchParams(address.query),
}))

const get = vi.spyOn(http, "GET")
let items: FindingEvidence[]
let failure: never | undefined

const evidenceAsked = () =>
  (get.mock.calls as unknown as [string, { params: { query?: unknown } }][])
    .filter(([path]) => path.endsWith("/evidence"))
    .at(-1)?.[1].params.query

beforeAll(completeDom)
beforeEach(() => {
  items = [evidence()]
  failure = undefined
  address.query = ""
  window.history.replaceState(null, "", "/findings/f1")
  get.mockReset()
  get.mockImplementation((async (path: string) => {
    if (path.endsWith("/evidence")) return answer(items, items.length)
    if (path.endsWith("/occurrences")) return answer([evidence()])
    return failure ?? answer(finding)
  }) as never)
})
afterEach(cleanup)

it("keeps apart what ZAP says and what a person says", async () => {
  show(<FindingPage id="f1" />)
  await screen.findByRole("heading", { level: 1, name: "Header missing" })
  expect(screen.getAllByText("ZAP severity").length).toBeGreaterThan(0)
  expect(screen.getAllByText("ZAP confidence").length).toBeGreaterThan(0)
  expect(screen.getAllByText("Not reviewed").length).toBeGreaterThan(0)
  expect(screen.getByText("A header is not there.")).toBeTruthy()
  expect(screen.getByRole("link", { name: "CWE-693" })).toBeTruthy()
  expect(await screen.findByText("Complete evidence")).toBeTruthy()
  expect(document.body.textContent).not.toMatch(/true positive/i)
})

it("tells the decision of a person from what ZAP says", async () => {
  get.mockImplementation((async (path: string) =>
    path.endsWith("/evidence")
      ? answer(items)
      : answer({ ...finding, reviewState: "TRUE_POSITIVE" })) as never)
  show(<FindingPage id="f1" />)
  expect((await screen.findAllByText("True positive")).length).toBeGreaterThan(0)
  expect(screen.getByText(/A person decided it/)).toBeTruthy()
  expect(screen.queryByText("Not reviewed")).toBeNull()
})

it("goes from an occurrence to its evidence", async () => {
  address.query = "tab=occurrences"
  show(<FindingPage id="f1" />)
  const button = await screen.findByRole("button", { name: /^See the evidence of/ })
  expect(screen.getByRole("link", { name: "Nightly" }).getAttribute("href")).toBe(
    "/projects/p1/targets/t1/scans/s1",
  )
  fireEvent.click(button)
  expect(window.location.search).toBe("?tab=evidence&alert=a1")
})

it("shows the HTML of an answer as text, and runs none of it", async () => {
  address.query = "tab=evidence"
  const { container } = show(<FindingPage id="f1" />)
  const body = await screen.findByRole("region", { name: "Response body" })
  expect(body.textContent).toBe(exchange.responseBody)
  expect(body.querySelector("img, b, script")).toBeNull()
  expect(container.querySelector("iframe")).toBeNull()
  expect("ran" in window).toBe(false)
  expect(body.querySelector("mark")?.textContent).toBe("needle")
  expect(screen.getByText(/whole answer had 9,000 characters/)).toBeTruthy()
  expect(screen.getByText(exchange.sha256)).toBeTruthy()
  expect(screen.getByText("Unchanged")).toBeTruthy()
  expect(screen.getByText("42 ms")).toBeTruthy()
})

it("warns when what is stored is no longer what was collected", async () => {
  address.query = "tab=evidence"
  items = [evidence({ exchanges: [{ ...exchange, intact: false }] })]
  show(<FindingPage id="f1" />)
  expect(
    within(await screen.findByText("Changed since it was collected").then(
      (title) => title.closest<HTMLElement>("[role=alert]")!,
    )).getByText(/Do not rely on it/),
  ).toBeTruthy()
  expect(screen.queryByText("Unchanged")).toBeNull()
})

it("shows both requests of an attack", async () => {
  address.query = "tab=evidence"
  items = [evidence({ exchanges: [exchange, { ...exchange, kind: "ORIGINAL" }] })]
  show(<FindingPage id="f1" />)
  expect(await screen.findByRole("tab", { name: "Before the attack" })).toBeTruthy()
})

it("says what a partial evidence lacks", async () => {
  address.query = "tab=evidence"
  items = [evidence({ completeness: "PARTIAL", exchanges: [] })]
  show(<FindingPage id="f1" />)
  expect(await screen.findByText("Partial evidence")).toBeTruthy()
  expect(screen.getByText(/were not kept for this alert/)).toBeTruthy()
})

it("does not call a finding false because it has no evidence", async () => {
  address.query = "tab=evidence&alert=a9"
  items = []
  show(<FindingPage id="f1" />)
  expect(await screen.findByText("No evidence for this occurrence")).toBeTruthy()
  expect(screen.getByText(/does not make it a false positive/)).toBeTruthy()
  expect(evidenceAsked()).toEqual({ page: 1, limit: 5, alertId: "a9" })
  fireEvent.click(screen.getByRole("button", { name: "Show all the evidence" }))
  await waitFor(() => expect(evidenceAsked()).toMatchObject({ alertId: undefined }))
  expect(window.location.search).toBe("?tab=evidence")
})

it("does not tell a finding that is gone from one that is not shared", async () => {
  failure = refusal(404, "FINDING_NOT_FOUND", "Not found")
  show(<FindingPage id="f1" />)
  expect(await screen.findByText("Finding not found")).toBeTruthy()
})
