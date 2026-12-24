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
import { CapabilitiesCatalog } from "@/components/zap/capabilities/capabilities-catalog"
import { meQuery } from "@/lib/api/account"
import { http } from "@/lib/api/http"
import type { CurrentUser } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

let address = ""
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(address),
}))

const get = vi.spyOn(http, "GET")

const known = [
  { name: "ACTIVE_SCAN", available: true },
  { name: "TRADITIONAL_SPIDER", available: true },
  { name: "AI_AUTHENTICATION", available: false },
]
let capabilities: typeof known

beforeEach(() => {
  address = ""
  capabilities = known
  get.mockReset().mockImplementation(((path: string) =>
    Promise.resolve({
      data: {
        data: path.endsWith("/stats")
          ? { byType: [{ type: "ACTIVE", count: 67 }] }
          : path.endsWith("/capabilities")
            ? {
                capabilities: capabilities.map((capability) => ({
                  ...capability,
                  missingAddOns: capability.available ? [] : ["llm"],
                })),
              }
            : { capabilities },
        meta: {},
      },
      response: new Response(),
    })) as never)
})
afterEach(cleanup)

function open(role: CurrentUser["role"] = "VIEWER") {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, { userId: "u1", role } as CurrentUser)
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <CapabilitiesCatalog />
      </TooltipProvider>
    </QueryClientProvider>,
  )
}
const called = () => get.mock.calls.map((call: unknown[]) => call[0])

it("lists the capabilities in the order of a test, and narrows them from a figure", async () => {
  open()
  const names = () =>
    screen
      .getAllByRole("row")
      .slice(1)
      .map((row) => within(row).getAllByRole("button")[0].textContent)
  await screen.findByRole("button", { name: "Active scan" })
  expect(names()).toHaveLength(3)
  expect(names()[2]).toBe("Active scan")

  fireEvent.click(screen.getByRole("button", { name: "Only show: Unavailable" }))
  expect(names()).toHaveLength(1)
  expect(names()[0]).not.toBe("Active scan")
})

it("tells what is missing to administrators only", async () => {
  address = "tab=capabilities&availability=UNAVAILABLE"
  const openSheet = async () => {
    fireEvent.click(await screen.findByRole("button", { name: "AI sign-in" }))
    return within(await screen.findByRole("dialog"))
  }
  open()
  expect((await openSheet()).getByRole("alert").textContent).not.toMatch(/\bllm\b/)
  expect(called()).not.toContain("/api/v1/zap/capabilities")
  cleanup()

  open("ADMIN")
  const sheet = await openSheet()
  expect(sheet.getByRole("alert").textContent).toContain("llm")
  expect(called()).toContain("/api/v1/zap/capabilities")
})

it("draws the steps of a test, and says when nothing is known", async () => {
  address = "tab=capabilities&view=flow"
  open()
  await screen.findByRole("heading", { name: "Attack" })
  fireEvent.click(screen.getByRole("button", { name: /Active scan/ }))
  const sheet = within(await screen.findByRole("dialog", { name: "Active scan" }))
  expect(
    sheet.getByRole("link", { name: /See in full page/ }).getAttribute("href"),
  ).toMatch(/^\/zap\/capabilities\//)
  cleanup()

  capabilities = known.map((capability) => ({ ...capability, available: false }))
  open()
  await screen.findByText("Nothing is known yet")
})
