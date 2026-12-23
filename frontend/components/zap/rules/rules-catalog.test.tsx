// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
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

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")

const rule = {
  id: "r1",
  pluginId: 40012,
  alertRef: "40012",
  name: "Cross Site Scripting (Reflected)",
  ruleType: "ACTIVE",
  risk: "HIGH",
  cweId: 79,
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
  fireEvent.click(await screen.findByRole("button", { name: /High/ }))
  await vi.waitFor(() => expect(lastQuery()).toMatchObject({ risk: "HIGH" }))

  fireEvent.change(screen.getByLabelText("CWE number"), {
    target: { value: "CWE-79" },
  })
  await vi.waitFor(() =>
    expect(lastQuery()).toMatchObject({ risk: "HIGH", cwe: 79, page: 1 }),
  )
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
