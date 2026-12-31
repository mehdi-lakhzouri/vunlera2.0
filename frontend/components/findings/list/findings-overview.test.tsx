// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { listed } from "@/components/findings/finding-fixtures"
import { FindingsOverview } from "@/components/findings/list/findings-overview"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { http } from "@/lib/api/http"
import type { FindingItem } from "@/lib/api/models"

const address = vi.hoisted(() => ({ query: "", push: vi.fn() }))
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: address.push }),
  usePathname: () => "/findings",
  useSearchParams: () => new URLSearchParams(address.query),
}))

const get = vi.spyOn(http, "GET")
let findings: FindingItem[]
let total: number | undefined
let failure: never | undefined

type Query = Record<string, unknown>
const asked = (path: string) =>
  (get.mock.calls as unknown as [string, { params?: { query?: Query } }][])
    .filter(([called]) => called === path)
    .map(([, init]) => init.params?.query ?? {})
const listAsked = () => asked("/api/v1/findings").at(-1)
const statsAsked = () => asked("/api/v1/findings/stats").at(-1)

beforeAll(completeDom)
beforeEach(() => {
  findings = [listed()]
  total = undefined
  failure = undefined
  address.query = ""
  address.push.mockClear()
  window.history.replaceState(null, "", "/findings")
  get.mockReset()
  get.mockImplementation((async (path: string) => {
    if (path === "/api/v1/findings") return failure ?? answer(findings, total ?? findings.length)
    if (path === "/api/v1/findings/stats") {
      return (
        failure ??
        answer({
          total: findings.length,
          severities: { high: 7, medium: 0, low: 0, informational: 0 },
          confidences: { falsePositive: 0, low: 0, medium: 1, high: 0, confirmed: 0 },
          new: 5,
          recurring: 6,
        })
      )
    }
    return answer({ id: "p1", name: "Audit" })
  }) as never)
})
afterEach(cleanup)

const table = async () => {
  await screen.findAllByRole("button", { name: /^Actions for/ })
  return screen.getByRole("table", { name: "Findings" })
}

it("lists the findings with what ZAP says, and links to each", async () => {
  show(<FindingsOverview />)
  const row = within(await table()).getAllByRole("row")[1]
  for (const text of ["High", "Medium", "Recurring", "12 alerts in 3 scans", "Audit"]) {
    expect(within(row).getByText(text), text).toBeTruthy()
  }
  expect(
    within(row).getByRole("link", { name: "Header missing" }).getAttribute("href"),
  ).toBe("/findings/f1")
})

it("starts from what the address asks, and lets the API filter", async () => {
  total = 30
  address.query =
    "project=p1&target=t1&scan=s1&severity=LOW&confidence=HIGH&cwe=79&tracking=NEW&evidence=NONE&search=cart&sort=title&order=asc&page=2"
  show(<FindingsOverview />)
  await table()
  expect(listAsked()).toEqual({
    projectId: "p1",
    targetId: "t1",
    scanId: "s1",
    severity: ["LOW"],
    confidence: ["HIGH"],
    cweId: 79,
    tracking: "NEW",
    evidence: "NONE",
    search: "cart",
    sortBy: "title",
    sortOrder: "asc",
    page: 2,
    limit: 25,
  })
  expect(window.location.search).toContain("evidence=NONE")
  expect(window.location.search).toContain("page=2")
})

it("ignores what the address may not ask", async () => {
  address.query = "severity=CRITICAL&target=t1&scan=s1&cwe=abc&page=-3&view=map"
  show(<FindingsOverview />)
  await table()
  expect(listAsked()).toMatchObject({ page: 1, sortBy: "severity", sortOrder: "desc" })
  for (const name of ["severity", "targetId", "scanId", "cweId"]) {
    expect(listAsked()?.[name], name).toBeUndefined()
  }
})

it("narrows the list from a figure, which keeps counting", async () => {
  show(<FindingsOverview />)
  await table()
  fireEvent.click(await screen.findByRole("button", { name: /High severity/ }))
  await waitFor(() => expect(listAsked()?.severity).toEqual(["HIGH"]))
  expect(statsAsked()?.severity).toBeUndefined()
  expect(window.location.search).toBe("?severity=HIGH")
})

it("shows cards when asked", async () => {
  address.query = "view=cards"
  show(<FindingsOverview />)
  expect(await screen.findByRole("link", { name: "Open Header missing" })).toBeTruthy()
  expect(screen.queryByRole("table")).toBeNull()
})

it("tells an empty account from filters that match nothing", async () => {
  findings = []
  show(<FindingsOverview />)
  expect(await screen.findByText("No finding yet")).toBeTruthy()
  await waitFor(() => expect(screen.queryByText("High severity")).toBeNull())
  cleanup()
  address.query = "severity=LOW"
  show(<FindingsOverview />)
  expect(await screen.findByText("No match")).toBeTruthy()
})

it("says it when the findings cannot be read", async () => {
  failure = refusal(500, "INTERNAL_ERROR", "Something failed")
  show(<FindingsOverview />)
  expect(await screen.findByRole("button", { name: /Try again|Retry/ })).toBeTruthy()
})

it("never mixes the AI verdict with ZAP nor with a person", async () => {
  findings = [
    listed({ analysisState: "ANALYSED", analysisId: "r1", aiVerdict: "FALSE_POSITIVE" }),
  ]
  show(<FindingsOverview />)
  const [head, row] = within(await table()).getAllByRole("row")
  const names = within(head).getAllByRole("columnheader").map(({ textContent }) => textContent)
  const cell = (name: string) => within(row).getAllByRole("cell")[names.indexOf(name)].textContent
  expect(cell("ZAP severity")).toBe("High")
  expect(cell("ZAP confidence")).toBe("Medium")
  expect(cell("AI verdict")).toBe("False positive")
  expect(cell("Human decision")).toBe("Not reviewed")
})

it("filters by the AI verdict and by the analysis", async () => {
  address.query = "verdict=TRUE_POSITIVE&analysis=WAITING_FOR_REVIEW"
  show(<FindingsOverview />)
  await table()
  const wanted = { aiVerdict: "TRUE_POSITIVE", analysisState: "WAITING_FOR_REVIEW" }
  expect(listAsked()).toMatchObject(wanted)
  expect(statsAsked()).toMatchObject(wanted)
  expect(window.location.search).toBe("?verdict=TRUE_POSITIVE&analysis=WAITING_FOR_REVIEW")
})
