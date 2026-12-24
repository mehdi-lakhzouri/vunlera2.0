// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { RulesCatalog } from "@/components/zap/rules/rules-catalog"
import { TooltipProvider } from "@/components/ui/tooltip"
import { meQuery } from "@/lib/api/account"
import { http } from "@/lib/api/http"
import type {
  CurrentUser,
  ZapRule,
  ZapRuleItem,
  ZapRuleStats,
} from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

const push = vi.fn()
let address = ""
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(address),
}))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")

const rule = {
  id: "r1",
  pluginId: 40012,
  alertRef: "40012",
  name: "Cross Site Scripting (Reflected)",
  ruleType: "ACTIVE",
  risk: "HIGH",
  pluginName: "Cross Site Scripting",
  maturity: "release",
  cweId: 79,
  wascId: 8,
  addOnId: "ascanrules",
  available: true,
  documentationUrl: "https://www.zaproxy.org/docs/alerts/40012/",
  updatedAt: "2026-12-01T10:00:00.000Z",
} as ZapRuleItem

const details = {
  ...rule,
  description: "<img src=x onerror=alert(1)> is what an attacker sends.",
  solution: "Encode the output.",
  tags: [],
  referenceUrls: [],
  lastSyncedAt: "2026-12-01T10:00:00.000Z",
} as unknown as ZapRule

const stats: ZapRuleStats = {
  total: 1,
  available: 1,
  unavailable: 0,
  plugins: 1,
  undocumented: 0,
  byType: [{ type: "ACTIVE", count: 1 }],
  byRisk: [{ risk: "HIGH", count: 1 }],
  byAddOn: [{ addOnId: "ascanrules", count: 1 }],
}

const synced = {
  status: "SUCCEEDED",
  message: null,
  lastSuccessAt: "2026-12-01T10:00:00.000Z",
  added: 2,
  modified: 0,
  unavailable: 1,
  zapVersion: "2.17.1",
}

const answer = (data: unknown, total = 1) =>
  ({
    data: { data, meta: { pagination: { page: 1, limit: 10, total } } },
    response: new Response(),
  }) as never

let rules: ZapRuleItem[]
let state: object
let counts: ZapRuleStats

beforeEach(() => {
  address = ""
  push.mockReset()
  rules = [rule]
  state = synced
  counts = stats
  post.mockReset()
  get.mockReset().mockImplementation(((path: string) =>
    Promise.resolve(
      path.endsWith("/stats")
        ? answer(counts)
        : path.endsWith("/sync-status")
          ? answer(state)
          : path.endsWith("/{id}")
            ? answer(details)
            : answer(rules, rules.length),
    )) as never)
})
afterEach(cleanup)

function open(role: CurrentUser["role"]) {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, { userId: "u1", role } as CurrentUser)
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <RulesCatalog />
      </TooltipProvider>
    </QueryClientProvider>,
  )
}
const lastQuery = () =>
  (get.mock.calls as unknown as [string, unknown][])
    .filter(([path]) => path === "/api/v1/zap/rules")
    .map(([, init]) => (init as { params: { query: object } }).params.query)
    .at(-1)

it("filters by risk from the overview, and by CWE number", async () => {
  open("VIEWER")
  await screen.findByText(rule.name)
  fireEvent.click(await screen.findByRole("button", { name: "Only show: High risk" }))
  await vi.waitFor(() => expect(lastQuery()).toMatchObject({ risk: "HIGH" }))

  fireEvent.change(screen.getByLabelText("CWE number"), {
    target: { value: "CWE-79" },
  })
  await vi.waitFor(() =>
    expect(lastQuery()).toMatchObject({ risk: "HIGH", cwe: 79, page: 1 }),
  )
})

it("loads a card preview on demand and reuses the result in the details sheet", async () => {
  open("VIEWER")
  await screen.findByText(rule.name)
  fireEvent.click(screen.getByRole("radio", { name: "Cards" }))
  expect(screen.getByText(`Scan rule: ${rule.pluginName}`)).toBeTruthy()
  expect(screen.getByText("Release")).toBeTruthy()
  expect(screen.getByText("WASC-8")).toBeTruthy()

  const detailCalls = () =>
    get.mock.calls.filter((call: unknown[]) => call[0] === "/api/v1/zap/rules/{id}")
  expect(detailCalls()).toHaveLength(0)
  const preview = screen.getByRole("button", { name: /What it detects/ })
  fireEvent.click(preview)
  await screen.findByText(details.description!)
  expect(document.querySelector("img")).toBeNull()
  fireEvent.click(preview)
  fireEvent.click(
    screen.getByRole("button", { name: `View details of ${rule.name}` }),
  )
  // Radix changes tab on mouse down.
  fireEvent.mouseDown(await screen.findByRole("tab", { name: /Fix/ }))
  await screen.findByText("Encode the output.")
  expect(detailCalls()).toHaveLength(1)
})

it("opens a rule from its card, and shows its text as text", async () => {
  open("VIEWER")
  await screen.findByText(rule.name)
  fireEvent.click(screen.getByRole("radio", { name: "Cards" }))
  expect(screen.queryByRole("table")).toBeNull()

  fireEvent.click(
    screen.getByRole("button", { name: `View details of ${rule.name}` }),
  )
  await screen.findByText(details.description!)
  expect(document.querySelector("img")).toBeNull()
  expect(screen.getByRole("link", { name: "CWE-79" }).getAttribute("href")).toBe(
    "https://cwe.mitre.org/data/definitions/79.html",
  )
})

it("lets only administrators synchronize", async () => {
  rules = []
  counts = { ...stats, total: 0 }
  state = { ...synced, status: null }
  open("VIEWER")
  await screen.findByText("The catalog is empty")
  expect(screen.queryByRole("button", { name: "Synchronize" })).toBeNull()
  cleanup()

  post.mockResolvedValue(answer(synced))
  open("ADMIN")
  await screen.findByText("The catalog is empty")
  fireEvent.click(screen.getAllByRole("button", { name: "Synchronize" })[0])
  await vi.waitFor(() =>
    expect(post).toHaveBeenCalledWith("/api/v1/zap/rules/sync"),
  )
})

it("says that the last synchronization failed", async () => {
  state = { ...synced, status: "FAILED", message: "ZAP did not answer." }
  open("ADMIN")
  await screen.findByText("The last synchronization failed")
  screen.getByText(/ZAP did not answer\./)
})

it("opens on what the address asks for, and one column per risk", async () => {
  address = "tab=rules&view=board&type=ACTIVE&risk=NOTHING"
  rules = [
    rule,
    { ...rule, id: "r2", pluginId: 10010, name: "Cookie without a flag", risk: "LOW" },
  ]
  open("VIEWER")
  const high = within(await screen.findByRole("region", { name: "High: 1 alert" }))
  screen.getByRole("region", { name: "Low: 1 alert" })
  // An empty column keeps its place, folded.
  const medium = within(screen.getByRole("region", { name: "Medium: 0 alerts" }))
  expect(medium.getByRole<HTMLButtonElement>("button").disabled).toBe(true)
  // A risk that does not exist is ignored.
  expect(lastQuery()).toMatchObject({ type: "ACTIVE", limit: 100 })
  expect(lastQuery()).not.toHaveProperty("risk", "NOTHING")

  fireEvent.click(high.getByRole("button", { name: rule.name }))
  await screen.findByRole("dialog", { name: rule.name })
})

it("stacks the alerts of one scan rule, and goes from card to card with the arrows", async () => {
  address = "tab=rules&view=board"
  const hash = { ...rule, pluginId: 10097, pluginName: "Hash Disclosure" }
  rules = [
    { ...hash, id: "h1", alertRef: "10097-10", name: "Hash Disclosure - MD5 Crypt" },
    { ...hash, id: "h2", alertRef: "10097-2", name: "Hash Disclosure - BCrypt" },
    { ...rule, id: "r2", pluginId: 10010, name: "Cookie without a flag", risk: "LOW" },
  ]
  open("VIEWER")
  const stack = await screen.findByRole("button", { name: "Hash Disclosure" })
  expect(screen.queryByText("BCrypt")).toBeNull()
  fireEvent.click(stack)
  const alerts = within(screen.getByRole("list", { name: "Alerts of Hash Disclosure" }))
  expect(alerts.getAllByRole("button").map(({ textContent }) => textContent)).toEqual([
    "BCrypt10097-2",
    "MD5 Crypt10097-10",
  ])

  // One stop for Tab, then the arrows.
  const cookie = screen.getByRole("button", { name: "Cookie without a flag" })
  expect([stack.tabIndex, cookie.tabIndex]).toEqual([0, -1])
  stack.focus()
  fireEvent.keyDown(stack, { key: "ArrowDown" })
  expect(document.activeElement?.textContent).toBe("BCrypt10097-2")
  fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" })
  expect(document.activeElement).toBe(cookie)
  expect([stack.tabIndex, cookie.tabIndex]).toEqual([-1, 0])

  // Folding a column does not lose the focus.
  fireEvent.click(screen.getByRole("button", { name: "Fold Low" }))
  const unfold = screen.getByRole("button", { name: "Unfold Low" })
  expect(document.activeElement).toBe(unfold)
  fireEvent.click(unfold)
  screen.getByRole("button", { name: "Cookie without a flag" })
})

it("opens the panel from a row, and leads to the whole page", async () => {
  open("VIEWER")
  fireEvent.click(await screen.findByText(rule.name))
  const sheet = within(await screen.findByRole("dialog", { name: rule.name }))
  const tabs = await sheet.findAllByRole("tab")
  expect(tabs.map((tab) => tab.textContent?.trim())).toEqual([
    "Overview",
    "Fix",
    "Standards",
    "In ZAP",
  ])
  expect(
    sheet.getByRole("link", { name: /See in full page/ }).getAttribute("href"),
  ).toBe("/zap/rules/r1")
})
