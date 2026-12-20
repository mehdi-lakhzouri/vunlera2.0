// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { ProjectForm } from "@/components/projects/project-form"
import { ApiError } from "@/lib/api/errors"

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
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ProjectForm
        title="New project"
        description="An engagement"
        submitLabel="Create project"
        onSubmit={onSubmit}
        onClose={onClose}
      />
    </QueryClientProvider>
  )
})
afterEach(cleanup)

const click = (name: string) =>
  fireEvent.click(screen.getByRole("button", { name }))
const currentStep = () =>
  document.querySelector("[aria-current=step]")?.textContent

it("stays on the first step until it is valid", async () => {
  click("Next")
  await screen.findByText("Name is required.")
  expect(currentStep()).toBe("Project")
})

it("creates the project from the second step only", async () => {
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Acme" } })
  click("Next")
  const create = await screen.findByRole("button", { name: "Create project" })
  expect(currentStep()).toBe("Engagement")
  expect(onSubmit).not.toHaveBeenCalled()

  fireEvent.click(create)
  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ name: "Acme", engagementStartsAt: null })
  )
})

it("goes back to the step that the API refused", async () => {
  onSubmit.mockRejectedValue(
    new ApiError("VALIDATION_ERROR", "Invalid", 400, {
      details: [{ field: "name", messages: ["Choose another name."] }],
    })
  )
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Acme" } })
  click("Next")
  fireEvent.click(await screen.findByRole("button", { name: "Create project" }))
  await screen.findByText("Choose another name.")
  expect(currentStep()).toBe("Project")
  expect(document.activeElement).toBe(screen.getByLabelText("Name"))
  expect(onClose).not.toHaveBeenCalled()
})
