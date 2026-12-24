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

import { TooltipProvider } from "@/components/ui/tooltip"
import { PoliciesCatalog } from "@/components/zap/policies/policies-catalog"
import { meQuery } from "@/lib/api/account"
import { http } from "@/lib/api/http"
import type {
  CurrentUser,
  ZapPoliciesSync,
  ZapPolicyCompatibility,
  ZapPolicyItem,
  ZapPolicyRule,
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

const DATE = "2026-12-01T10:00:00.000Z"

const policy: ZapPolicyItem = {
  id: "p1",
  name: "Dev CICD",
  description: "For developers, in a pipeline.",
  source: "ADD_ON",
  sourceName: "scanpolicies",
  status: "AVAILABLE",
  enabledRules: 13,
  disabledRules: 40,
  missingRules: 0,
  zapVersion: "2.17.1",
  lastSyncedAt: DATE,
  updatedAt: DATE,
}

const rule: ZapPolicyRule = {
  pluginId: 40012,
  enabled: true,
  attackStrength: "DEFAULT",
  alertThreshold: "HIGH",
  dependencies: [],
  dependenciesAvailable: true,
  available: true,
  name: "Cross Site Scripting (Reflected)",
  maturity: "release",
  addOnId: "ascanrules",
  alerts: [
    { id: "r1", alertRef: "40012-1", name: "XSS", risk: "HIGH", cweId: 79 },
  ],
}

const compatible: ZapPolicyCompatibility = {
  policyId: "p1",
  status: "AVAILABLE",
  compatible: true,
  staleReasons: [],
  missingRules: [],
  unmetDependencies: [],
  unlistedRules: [],
  zapVersion: "2.17.1",
  policiesSyncedAt: DATE,
  rulesSyncedAt: DATE,
}

const synced: ZapPoliciesSync = {
  status: "SUCCEEDED",
  message: null,
  lastAttemptAt: DATE,
  lastSuccessAt: DATE,
  added: 2,
  modified: 0,
  unavailable: 0,
  zapVersion: "2.17.1",
}
const never: ZapPoliciesSync = {
  ...synced,
  status: null,
  lastAttemptAt: null,
  lastSuccessAt: null,
}

const answer = (data: unknown, total = 1) =>
  ({
    data: { data, meta: { pagination: { page: 1, limit: 10, total } } },
    response: new Response(),
  }) as never

const API = "/api/v1/zap/policies"
let answers: Record<string, unknown>

beforeEach(() => {
  address = ""
  answers = {
    [API]: [policy],
    [`${API}/stats`]: {
      total: 1,
      byStatus: [
        { status: "AVAILABLE", count: 1 },
        { status: "STALE", count: 0 },
      ],
      bySource: [
        { source: "ADD_ON", count: 1 },
        { source: "UNKNOWN", count: 0 },
      ],
    },
    [`${API}/sync-status`]: synced,
    [`${API}/{id}`]: {
      ...policy,
      configurationHash: "ab".repeat(32),
      available: true,
      unavailableAt: null,
      createdAt: DATE,
    },
    [`${API}/{id}/rules`]: [rule],
    [`${API}/{id}/compatibility`]: compatible,
    "/api/v1/zap/rules/sync-status": synced,
  }
  post.mockReset()
  get.mockReset().mockImplementation(((path: string) =>
    Promise.resolve(
      answer(answers[path], (answers[path] as unknown[]).length ?? 1),
    )) as never)
})
afterEach(cleanup)

function open(role: CurrentUser["role"] = "VIEWER") {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, { userId: "u1", role } as CurrentUser)
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <PoliciesCatalog />
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

const lastQuery = (path: string) =>
  (get.mock.calls as unknown as [string, unknown][])
    .filter(([called]) => called === path)
    .map(([, init]) => (init as { params: { query: object } }).params.query)
    .at(-1)

const showTab = async (name: string) => {
  fireEvent.click(await screen.findByRole("button", { name: policy.name }))
  // Radix changes tab on mouse down.
  fireEvent.mouseDown(await screen.findByRole("tab", { name }))
}

it("filters by status from the overview, and searches", async () => {
  open()
  await screen.findByText(policy.name)
  screen.getByText("of 53 rules on", { exact: false })
  fireEvent.click(await screen.findByRole("button", { name: "Only show: Ready" }))
  await vi.waitFor(() =>
    expect(lastQuery(API)).toMatchObject({ status: "AVAILABLE", page: 1 }),
  )
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "cicd" } })
  await vi.waitFor(() =>
    expect(lastQuery(API)).toMatchObject({ search: "cicd" }),
  )
})

it("opens a policy from its card, and says that its origin is deduced", async () => {
  open()
  await screen.findByText(policy.name)
  fireEvent.click(screen.getByRole("radio", { name: "Cards" }))
  expect(screen.queryByRole("table")).toBeNull()
  fireEvent.click(
    screen.getByRole("button", { name: `View details of ${policy.name}` }),
  )
  const sheet = within(await screen.findByRole("dialog"))
  await sheet.findByText("Deduced from its name")
  sheet.getByText(/ZAP does not tell where a policy comes from/)
})

it("lists the rules, and explains a default that ZAP hides", async () => {
  open()
  await showTab("Rules")
  const sheet = within(screen.getByRole("dialog"))
  const trigger = await sheet.findByRole("button", { name: /Cross Site/ })
  expect(trigger.textContent).toContain("Strength: Policy default")
  expect(trigger.textContent).toContain("Threshold: High")
  sheet.getByText("“Policy default” hides a value")
  fireEvent.click(trigger)
  await sheet.findByText("XSS")

  answers[`${API}/{id}/rules`] = [
    { ...rule, name: null, available: false, alerts: [] },
  ]
  fireEvent.change(sheet.getByRole("searchbox"), { target: { value: "40012" } })
  await sheet.findByText("Missing in ZAP")
  sheet.getByText("Rule 40012")
  expect(lastQuery(`${API}/{id}/rules`)).toMatchObject({ search: "40012" })
})

it("says why a policy is not reliable, and what the check cannot see", async () => {
  answers[`${API}/{id}/compatibility`] = {
    ...compatible,
    status: "STALE",
    compatible: false,
    staleReasons: ["VERSION_CHANGED"],
    missingRules: [{ pluginId: 40099, enabled: true, reason: "UNAVAILABLE" }],
    unmetDependencies: [{ pluginId: 40014, dependencies: [] }],
    unlistedRules: [40050],
  }
  open()
  await showTab("Compatibility")
  const sheet = within(screen.getByRole("dialog"))
  await sheet.findByText("ZAP was updated to another version.")
  sheet.getByText("Rule 40099, on")
  sheet.getByText("Rule 40014")
  sheet.getByText("40050")
  sheet.getByText("Compatibility covers installed rules only")
})

it("lets only administrators synchronize", async () => {
  answers[API] = []
  answers[`${API}/stats`] = { total: 0, byStatus: [], bySource: [] }
  answers[`${API}/sync-status`] = never
  open()
  await screen.findByText("The catalog is empty")
  expect(screen.queryByRole("button", { name: "Synchronize" })).toBeNull()
  cleanup()

  post.mockResolvedValue(answer(synced))
  open("ADMIN")
  await screen.findByText("The catalog is empty")
  fireEvent.click(screen.getAllByRole("button", { name: "Synchronize" })[0])
  await vi.waitFor(() => expect(post).toHaveBeenCalledWith(`${API}/sync`))
})

it("sends administrators to the rules when they were never read", async () => {
  answers[API] = []
  answers[`${API}/stats`] = { total: 0, byStatus: [], bySource: [] }
  answers[`${API}/sync-status`] = never
  answers["/api/v1/zap/rules/sync-status"] = never
  open("ADMIN")
  const link = await screen.findByRole("link", { name: "Open ZAP rules" })
  expect(link.getAttribute("href")).toBe("/zap?tab=rules")
  expect(screen.queryByRole("button", { name: "Synchronize" })).toBeNull()
})

it("says that the last synchronization failed", async () => {
  answers[`${API}/sync-status`] = {
    ...synced,
    status: "FAILED",
    message: "ZAP did not answer.",
  }
  open("ADMIN")
  await screen.findByText("The last synchronization failed")
  screen.getByText(/ZAP did not answer\. The catalog is as it was before\./)
})

it("compares the policies rule by rule", async () => {
  address = "tab=policies&view=map"
  answers[`${API}/{id}/rules`] = [
    rule,
    { ...rule, pluginId: 40018, name: "SQL Injection", enabled: false },
  ]
  open()
  await screen.findByText(rule.name!)
  screen.getByText("On in 1 of the 1 policy below")
  expect(
    screen.getByRole("link", { name: "See the rule" }).getAttribute("href"),
  ).toBe("/zap/rules/r1")

  fireEvent.click(screen.getByRole("button", { name: "Next rule" }))
  screen.getByText("SQL Injection")
  screen.getByText("On in 0 of the 1 policy below")
  fireEvent.click(screen.getByRole("button", { name: policy.name }))
  await screen.findByRole("dialog", { name: policy.name })
})
