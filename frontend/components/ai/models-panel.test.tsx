// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { Toaster } from "sonner"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { ModelsPanel } from "@/components/ai/models-panel"
import { http } from "@/lib/api/http"
import { createQueryClient } from "@/lib/api/query"

const reply = (data: unknown) => ({ data: { data, meta: {} }, response: new Response() })
const model = (id: string) => ({
  id,
  providerId: "p",
  displayName: id,
  modelIdentifier: id,
  modelType: "CHAT",
  contextWindow: 4096,
  maxOutputTokens: 2048,
  capabilities: {},
  inputCostPerMillion: 0,
  outputCostPerMillion: 0,
  enabled: true,
})
const answers: Record<string, unknown> = {
  providers: [{ id: "p", name: "Gemini", providerType: "GEMINI", enabled: true, status: "CONNECTED" }],
  models: [model("used"), model("free")],
  profiles: [{ name: "FAST", primaryModelId: "used", fallbackModelId: null }],
}
const remove = vi.spyOn(http, "DELETE")

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.spyOn(http, "GET").mockImplementation((async (path: string) =>
    reply(answers[path.split("/").pop()!])) as never)
  remove.mockReset()
  remove.mockImplementation((async () => reply(model("free"))) as never)
  render(
    <QueryClientProvider client={createQueryClient()}>
      <ModelsPanel />
      <Toaster />
    </QueryClientProvider>,
  )
})
afterEach(cleanup)

it("deletes a model once confirmed", async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Delete free" }))
  expect(remove).not.toHaveBeenCalled()
  // Without a pointer, as assistive technology does.
  fireEvent.click(await screen.findByRole("button", { name: "Hold to delete model" }))
  await waitFor(() =>
    expect(remove).toHaveBeenCalledWith("/api/v1/ai/models/{id}", {
      params: { path: { id: "free" } },
    }),
  )
})

it("says which profile keeps a model", async () => {
  await screen.findByText("Profiles")
  fireEvent.click(screen.getByRole("button", { name: "Delete used" }))
  await screen.findByText(/used is used by: /)
  expect(screen.queryByRole("alertdialog")).toBeNull()
  expect(remove).not.toHaveBeenCalled()
})
