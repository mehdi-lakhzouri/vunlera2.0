// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"
import { AddOnsPanel } from "@/components/zap/add-ons-panel"
import { http } from "@/lib/api/http"
import type { ZapAddOnsChange, ZapManagedAddOn } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")

const addOn = (id: string, changes: Partial<ZapManagedAddOn>): ZapManagedAddOn => ({
  id,
  name: id,
  status: "release",
  installedVersion: "1.0.0",
  availableVersion: null,
  capabilities: [],
  experimentalRules: false,
  ...changes,
})
const managed = [
  addOn("Spider", {}),
  addOn("OpenAPI", { availableVersion: "2.0.0", capabilities: ["OPENAPI_IMPORT"] }),
  addOn("OAST", { installedVersion: null, availableVersion: "0.27.0", status: "beta" }),
  addOn("Beta rules", {
    installedVersion: null,
    availableVersion: "64",
    status: "beta",
    experimentalRules: true,
  }),
]
let change: ZapAddOnsChange | null
let updatesKnown: boolean

const answer = (data: unknown) =>
  Promise.resolve({ data: { data, meta: {} }, response: new Response() })

beforeEach(() => {
  change = null
  updatesKnown = true
  get.mockReset().mockImplementation(((path: string) =>
    answer(
      path.endsWith("/settings")
        ? { configured: true, enabled: true }
        : {
            status: "CONNECTED",
            addOns: [],
            managed,
            updatesKnown,
            change,
            retrievedAt: "2026-12-31T10:00:00Z",
            stale: false,
          },
    )) as never)
  post.mockReset().mockImplementation((() => answer({ change: null })) as never)
})
afterEach(cleanup)

const open = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TooltipProvider>
        <AddOnsPanel />
      </TooltipProvider>
    </QueryClientProvider>,
  )
const enabled = async (name: string) => {
  const button = await screen.findByRole<HTMLButtonElement>("button", { name })
  await vi.waitFor(() => expect(button.disabled).toBe(false))
  return button
}
const installed = () => post.mock.calls.map((call: unknown[]) => call[1])

it("installs in a group only what is proven", async () => {
  open()
  fireEvent.click(await enabled("Install or update all 2"))
  const dialog = within(await screen.findByRole("alertdialog"))
  expect(dialog.getByText(/OpenAPI, OAST/)).toBeTruthy()
  fireEvent.click(dialog.getByRole("button", { name: "Install" }))
  await vi.waitFor(() =>
    expect(installed()).toEqual([{ body: { addOns: ["OpenAPI", "OAST"] } }]),
  )
  // Nothing to do for what is up to date.
  expect(screen.queryByRole("button", { name: /Spider/ })).toBeNull()
})

it("warns before it installs rules that are still being tested", async () => {
  open()
  fireEvent.click(await enabled("Install Beta rules"))
  const dialog = within(await screen.findByRole("alertdialog"))
  expect(dialog.getByText(/laboratory/)).toBeTruthy()
  fireEvent.click(dialog.getByRole("button", { name: "Install" }))
  await vi.waitFor(() => expect(installed()).toHaveLength(1))
})

it("waits for the installation that runs", async () => {
  change = {
    addOns: ["OAST"],
    status: "RUNNING",
    message: null,
    startedAt: "2026-12-31T10:00:00Z" as never,
    endedAt: null,
  }
  open()
  expect(await screen.findByText("ZAP installs OAST")).toBeTruthy()
  const update = screen.getByRole<HTMLButtonElement>("button", { name: "Update OpenAPI" })
  expect(update.disabled).toBe(true)
})

it("tells why the last one failed, and when ZAP has no internet", async () => {
  updatesKnown = false
  change = {
    addOns: ["OAST"],
    status: "FAILED",
    message: "ZAP did not install OAST.",
    startedAt: "2026-12-31T10:00:00Z" as never,
    endedAt: "2026-12-31T10:01:00Z",
  }
  open()
  expect(await screen.findByText("ZAP did not install OAST.")).toBeTruthy()
  expect(screen.getByText(/it needs the internet/)).toBeTruthy()
})
