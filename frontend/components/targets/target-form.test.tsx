// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { TargetForm } from "@/components/targets/target-form"
import { TooltipProvider } from "@/components/ui/tooltip"
import { ApiError } from "@/lib/api/errors"
import type { Target } from "@/lib/api/models"

const onSubmit = vi.fn()
const onClose = vi.fn()

beforeAll(() => {
  // Radix measures its radio buttons, and jsdom has no layout.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})
beforeEach(() => {
  onSubmit.mockReset()
  onClose.mockReset()
})
afterEach(cleanup)

const open = (target?: Target) =>
  render(
    <TooltipProvider>
      <TargetForm
        target={target}
        title="Target"
        description="An application"
        submitLabel="Save"
        onSubmit={onSubmit}
        onClose={onClose}
      />
    </TooltipProvider>,
  )
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }))
const custom = () =>
  fireEvent.click(
    screen.getByRole("radio", { name: "Include and exclude rules" }),
  )

const approved: Target = {
  id: "t1",
  projectId: "p1",
  name: "Shop",
  baseUrl: "https://shop.example.com/app",
  environment: "STAGING",
  description: null,
  status: "ACTIVE",
  scopeStatus: "APPROVED",
  scopeRevision: 2,
  scope: {
    allowedOrigins: ["https://api.example.com", "https://shop.example.com"],
    includePaths: ["/app"],
    excludePaths: ["/app/logout"],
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

it("keeps the scope to the address by default", async () => {
  open()
  type("Name", "Shop")
  type("Address", "https://shop.example.com/app/")
  save()
  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onSubmit).toHaveBeenCalledWith({
    name: "Shop",
    baseUrl: "https://shop.example.com/app/",
    environment: "STAGING",
    description: null,
    scope: {
      allowedOrigins: ["https://shop.example.com"],
      includePaths: ["/app"],
      excludePaths: [],
    },
  })
})

it("adds what is typed or pasted, with the target's own address", async () => {
  open()
  type("Name", "Shop")
  type("Address", "https://shop.example.com")
  custom()
  fireEvent.click(screen.getByRole("radio", { name: "Exclude" }))
  const excluded = screen.getByLabelText("Path or address")
  fireEvent.paste(excluded, {
    clipboardData: { getData: () => "/logout\n/admin\n" },
  })
  fireEvent.change(excluded, { target: { value: "/billing" } })
  fireEvent.blur(excluded)
  save()
  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onSubmit.mock.calls[0][0].scope).toEqual({
    allowedOrigins: ["https://shop.example.com"],
    includePaths: ["/"],
    excludePaths: ["/logout", "/admin", "/billing"],
  })
})

it("explains a scope that leaves the target out", async () => {
  open()
  type("Name", "Shop")
  type("Address", "https://shop.example.com")
  custom()
  const included = screen.getByLabelText("Path or address")
  fireEvent.click(screen.getByRole("button", { name: "Remove /" }))
  fireEvent.change(included, { target: { value: "/api" } })
  fireEvent.keyDown(included, { key: "Enter" })
  save()
  await screen.findByText(/own path, \/, has to stay in the scope/)
  expect(onSubmit).not.toHaveBeenCalled()
})

it("does not save without a rule that was typed and refused", async () => {
  open()
  type("Name", "Shop")
  type("Address", "https://shop.example.com")
  custom()
  fireEvent.click(screen.getByRole("radio", { name: "Exclude" }))
  type("Path or address", "logout")
  fireEvent.blur(screen.getByLabelText("Path or address"))
  save()
  await screen.findByText("Correct or clear “logout” in the rules first.")
  expect(onSubmit).not.toHaveBeenCalled()
})

it("warns only when a change withdraws the approval", async () => {
  open(approved)
  const warning = "The scope will need a new approval"
  type("Name", "Online shop")
  expect(screen.queryByText(warning)).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Remove /app/logout" }))
  await screen.findByText(warning)
})

it("shows what the API refuses next to its field", async () => {
  onSubmit.mockRejectedValueOnce(
    new ApiError("TARGET_ALREADY_EXISTS", "Same address.", 409, {
      details: { field: "baseUrl" },
    }),
  )
  onSubmit.mockRejectedValueOnce(
    new ApiError("VALIDATION_ERROR", "Invalid", 400, {
      details: [{ field: "scope.excludePaths", messages: ["Refused path."] }],
    }),
  )
  open(approved)
  type("Name", "Online shop")
  save()
  await screen.findByText("Same address.")
  save()
  await screen.findByText("Refused path.")
  expect(onClose).not.toHaveBeenCalled()
})
