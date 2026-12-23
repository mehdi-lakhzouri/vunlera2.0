// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { ScopeCard } from "@/components/targets/scope-card"
import { TooltipProvider } from "@/components/ui/tooltip"
import { http } from "@/lib/api/http"
import type { Target } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

const patch = vi.spyOn(http, "PATCH")

beforeEach(() => {
  patch.mockReset()
})
afterEach(cleanup)

const target: Target = {
  id: "t1",
  projectId: "p1",
  name: "Shop",
  baseUrl: "https://shop.example.com/shop",
  environment: "STAGING",
  description: null,
  status: "ACTIVE",
  scopeStatus: "APPROVED",
  scopeRevision: 2,
  scope: {
    allowedOrigins: ["https://shop.example.com"],
    includePaths: ["/shop"],
    excludePaths: ["/shop/admin"],
  },
  scopeApprovedAt: "2026-12-01T10:00:00.000Z",
  scopeApprovedBy: null,
  createdBy: null,
  updatedBy: null,
  archivedAt: null,
  deletedAt: null,
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
}

const client = createQueryClient()
const card = (shown: Target, canEdit: boolean) => (
  <QueryClientProvider client={client}>
    <TooltipProvider>
      <ScopeCard target={shown} canEdit={canEdit} />
    </TooltipProvider>
  </QueryClientProvider>
)
const open = (canEdit = true) => render(card(target, canEdit))
const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }))
const rules = (name: string) =>
  within(screen.getByRole("list", { name })).getAllByRole("listitem")

function exclude(value: string) {
  fireEvent.click(screen.getByRole("radio", { name: "Exclude" }))
  const input = screen.getByLabelText("Path or address")
  fireEvent.change(input, { target: { value } })
  fireEvent.keyDown(input, { key: "Enter" })
}

it("saves several changes together, and warns about the approval", async () => {
  patch.mockResolvedValue({
    data: { data: target },
    response: new Response(),
  } as never)
  open()
  expect(screen.queryByRole("button", { name: "Save scope" })).toBeNull()
  exclude("/shop/logout")
  click("Remove /shop/admin")
  screen.getByText("1 added, 1 removed")
  screen.getByText(/Saving withdraws the approval/)
  expect(patch).not.toHaveBeenCalled()
  click("Save scope")
  await vi.waitFor(() => expect(patch).toHaveBeenCalledOnce())
  expect(patch.mock.calls[0][1]).toMatchObject({
    body: {
      scope: { includePaths: ["/shop"], excludePaths: ["/shop/logout"] },
    },
  })
  await vi.waitFor(() =>
    expect(screen.queryByRole("button", { name: "Save scope" })).toBeNull(),
  )
})

it("does not save a scope without the target itself", () => {
  open()
  exclude("/shop")
  screen.getByText("An exclusion leaves nothing of an included path.")
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Save scope" }).disabled,
  ).toBe(true)
  click("Discard")
  expect(rules("Exclude")).toHaveLength(1)
})

it("does not overwrite what someone else saved", () => {
  const { rerender } = open()
  exclude("/shop/logout")
  rerender(card({ ...target, scopeRevision: 3 }, true))
  screen.getByText(/Someone else changed this scope/)
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "Save scope" }).disabled,
  ).toBe(true)
})

it("only shows the rules to those who cannot change them", () => {
  open(false)
  expect(rules("Include")).toHaveLength(1)
  expect(screen.queryByLabelText("Path or address")).toBeNull()
  expect(screen.queryByRole("button", { name: /Remove/ })).toBeNull()
})

it("tells which rule decides for an address", () => {
  open()
  const answer = (value: string) => {
    const input = screen.getByLabelText("Try an address on this scope")
    fireEvent.change(input, { target: { value } })
    return document.getElementById(input.getAttribute("aria-describedby")!)
      ?.textContent
  }
  expect(answer("/shop/cart")).toBe("In scope. Allowed by /shop.")
  expect(answer("/shop/admin/users")).toBe("Out of scope. Excluded by /shop/admin.")
  expect(answer("/blog")).toBe("Out of scope. No included path covers it.")
  expect(answer("https://evil.example/shop")).toBe(
    "Out of scope. https://evil.example is not one of the addresses.",
  )
})
