// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { EditOllamaDialog } from "@/components/ai/ollama-edit-dialog"
import { OllamaSetup } from "@/components/ai/ollama-setup"
import { http } from "@/lib/api/http"
import type { AiProvider } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

const reply = (body: unknown, status = 200) =>
  (async () => ({
    ...(status < 300 ? { data: body } : { error: body }),
    response: new Response(null, { status }),
  })) as never
const post = vi.spyOn(http, "POST")
const patch = vi.spyOn(http, "PATCH")

const show = (dialog: React.ReactNode) =>
  render(<QueryClientProvider client={createQueryClient()}>{dialog}</QueryClientProvider>)
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const value = (label: string) => (screen.getByLabelText(label) as HTMLInputElement).value
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }))
const found = (...identifiers: string[]) =>
  reply({ data: { models: identifiers.map((identifier) => ({ identifier, contextWindow: null })) } })

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  post.mockReset()
  patch.mockReset()
})
afterEach(cleanup)

it("checks the address that the person chose, and detects the model", async () => {
  show(<OllamaSetup onBack={vi.fn()} onClose={vi.fn()} />)
  expect([value("Address"), value("Port")]).toEqual(["http://127.0.0.1", "11434"])

  // A whole address was pasted: its port goes to the other field.
  type("Address", "http://192.168.1.20:11500/v1")
  fireEvent.blur(screen.getByLabelText("Address"))
  expect([value("Address"), value("Port")]).toEqual(["http://192.168.1.20", "11500"])

  post.mockImplementationOnce(found("qwen3.5:4b"))
  press("Check connection")
  await screen.findByText("Ollama is reachable")
  expect(post).toHaveBeenLastCalledWith("/api/v1/ai/ollama/discover", {
    body: { address: "http://192.168.1.20", port: 11500 },
  })

  // The answer of another server proves nothing.
  type("Port", "11501")
  expect(screen.queryByText("Ollama is reachable")).toBeNull()
  type("Port", "11500")

  press("Next")
  await screen.findByLabelText("Model name")
  expect(value("Model name")).toBe("qwen3.5:4b")
  type("Model name", "llama3.2:3b")

  post
    .mockImplementationOnce(reply({ data: { providerId: "p1", modelId: "m1" } }, 201))
    .mockImplementationOnce(reply({ data: { connected: true, latencyMs: 420 } }))
  press("Add & test")
  await screen.findByText("Connected")
  expect(post).toHaveBeenNthCalledWith(2, "/api/v1/ai/ollama", {
    body: {
      name: "Ollama local",
      address: "http://192.168.1.20",
      port: 11500,
      modelIdentifier: "llama3.2:3b",
      contextWindow: 4096,
      maxOutputTokens: 2048,
    },
  })
  expect(screen.getByText(/answered in 420 ms/)).toBeTruthy()
})

it("says what is wrong, and lets the person correct it", async () => {
  show(<OllamaSetup onBack={vi.fn()} onClose={vi.fn()} />)
  type("Address", "not an address")
  press("Check connection")
  await screen.findByText(/Use an address such as/)
  expect(post).not.toHaveBeenCalled()

  type("Address", "http://127.0.0.1")
  const message = "Cannot reach Ollama. Start it, then check the address and the port."
  post.mockImplementationOnce(reply({ error: { code: "CONFLICT", message } }, 409))
  press("Check connection")
  await screen.findByText(message)

  // Reachable, with nothing installed: the name is typed.
  post.mockImplementationOnce(found())
  press("Check connection")
  await screen.findByText(/enter a model name manually/)
  press("Next")
  await screen.findByLabelText("Model name")
  expect(value("Model name")).toBe("")
})

it("moves a saved server to another address", async () => {
  const provider = {
    id: "p1",
    name: "Ollama local",
    providerType: "OLLAMA",
    baseUrl: "http://127.0.0.1:11434/v1",
    enabled: true,
  } as AiProvider
  const onClose = vi.fn()
  show(<EditOllamaDialog provider={provider} onClose={onClose} />)
  expect([value("Address"), value("Port")]).toEqual(["http://127.0.0.1", "11434"])
  type("Address", "http://10.0.0.5")
  patch.mockImplementationOnce(reply({ data: provider }))
  press("Save changes")
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(patch).toHaveBeenCalledWith("/api/v1/ai/providers/{id}", {
    params: { path: { id: "p1" } },
    body: { baseUrl: "http://10.0.0.5:11434/v1" },
  })
})
