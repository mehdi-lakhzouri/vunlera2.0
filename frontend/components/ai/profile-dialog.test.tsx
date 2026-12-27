// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { ProfileDialog } from "@/components/ai/profile-dialog"
import { TooltipProvider } from "@/components/ui/tooltip"
import { http } from "@/lib/api/http"
import type {
  AiModel,
  AiModelType,
  AiProfile,
  AiProvider,
} from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

const reply = (body: unknown, status = 200) =>
  (async () => ({
    ...(status === 200 ? { data: body } : { error: body }),
    response: new Response(null, { status }),
  })) as never
const put = vi.spyOn(http, "PUT")

const provider = { id: "p1", name: "Local", providerType: "OPENAI", enabled: true } as AiProvider
const model = (id: string, modelType: AiModelType) =>
  ({
    id,
    providerId: "p1",
    displayName: id,
    modelType,
    contextWindow: 4096,
    maxOutputTokens: modelType === "CHAT" ? 2048 : null,
    inputCostPerMillion: 0,
    outputCostPerMillion: 0,
    enabled: true,
  }) as AiModel
const saved = {
  version: 3,
  name: "FAST",
  primaryModelId: "qwen",
  fallbackModelId: null,
  temperature: null,
  maxOutputTokens: 1000,
  thinkingMode: "DISABLED",
  timeoutSeconds: 60,
  maxRetries: 2,
  description: null,
  enabled: true,
} as AiProfile

const onClose = vi.fn()
const open = (name: "FAST" | "EMBEDDING", profile?: AiProfile) =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TooltipProvider>
        <ProfileDialog
          name={name}
          profile={profile}
          models={[model("qwen", "CHAT"), model("vectors", "EMBEDDING")]}
          providers={[provider]}
          onClose={onClose}
        />
      </TooltipProvider>
    </QueryClientProvider>,
  )
const choice = (name: string) => screen.getByRole("radio", { name })
const save = () => fireEvent.click(screen.getByRole("button", { name: /^Save/ }))
const sent = () => (put.mock.calls[0][1] as { body: Record<string, unknown> }).body

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  onClose.mockReset()
  put.mockReset()
  put.mockImplementation(reply({ data: saved, meta: {}, error: null }))
})
afterEach(cleanup)

it("leaves a new profile to its provider", async () => {
  open("FAST")
  expect(choice("Default").getAttribute("aria-checked")).toBe("true")
  save()
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(sent().thinkingMode).toBe("DEFAULT")
})

it("shows the saved mode, explains and sends the new one", async () => {
  open("FAST", saved)
  expect(choice("Off").getAttribute("aria-checked")).toBe("true")
  fireEvent.click(choice("On"))
  expect(await screen.findByText(/allow a larger maximum output/)).toBeTruthy()
  save()
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(sent()).toMatchObject({ thinkingMode: "ENABLED", version: 3 })
})

it("shows on the field why a model refuses the mode", async () => {
  const message = "gemini: its thinking cannot be turned off"
  put.mockImplementation(
    reply(
      {
        data: null,
        meta: {},
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid request",
          details: [{ field: "thinkingMode", messages: [message] }],
        },
      },
      400,
    ),
  )
  open("FAST", saved)
  save()
  expect(await screen.findByText(new RegExp(message, "i"))).toBeTruthy()
  expect(onClose).not.toHaveBeenCalled()
})

it("does not offer thinking for embeddings", async () => {
  open("EMBEDDING")
  expect(screen.queryByRole("radio", { name: "Off" })).toBeNull()
  save()
  await waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(sent().thinkingMode).toBe("DEFAULT")
})
