// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { TooltipProvider } from "@/components/ui/tooltip"
import { CallbacksCard } from "@/components/zap/callbacks-card"
import { http } from "@/lib/api/http"
import type { ZapCallbacks } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}))

const get = vi.spyOn(http, "GET")
const put = vi.spyOn(http, "PUT")
const notReady: ZapCallbacks = {
  service: "PRIVATE",
  problem: "ADDRESS_MISSING",
  address: null,
  port: null,
  server: null,
  hasToken: false,
}
let callbacks: ZapCallbacks

const answer = (data: unknown) =>
  Promise.resolve({ data: { data, meta: {} }, response: new Response() })

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})
beforeEach(() => {
  callbacks = notReady
  get.mockReset().mockImplementation((() => answer(callbacks)) as never)
  put.mockReset().mockImplementation((() => answer(callbacks)) as never)
})
afterEach(cleanup)

const open = () =>
  render(
    <QueryClientProvider client={createQueryClient()}>
      <TooltipProvider>
        <CallbacksCard />
      </TooltipProvider>
    </QueryClientProvider>,
  )
const edit = async () => {
  open()
  fireEvent.click(await screen.findByRole("button", { name: "Edit callbacks" }))
  return within(await screen.findByRole("dialog"))
}
const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } })
const saved = () => put.mock.calls.map((call: unknown[]) => call[1])

it("says why the scans cannot use the callbacks yet", async () => {
  open()
  expect(await screen.findByText("Not ready: ZAP has no address to give")).toBeTruthy()
})

it("shows where the application calls, and what it changes", async () => {
  callbacks = { ...notReady, problem: null, address: "2001:db8::1", port: 9095 }
  open()
  expect(await screen.findByText("[2001:db8::1]:9095")).toBeTruthy()
  expect(screen.getByText(/Log4Shell is left out/)).toBeTruthy()
  expect(screen.queryByText(/Not ready/)).toBeNull()
})

it("sends the address and the port of ZAP", async () => {
  const dialog = await edit()
  type(dialog.getByLabelText("Address of ZAP"), "zap.example.com")
  type(dialog.getByLabelText("Port"), "70000")
  const save = dialog.getByRole("button", { name: "Save callbacks" })
  fireEvent.click(save)
  expect(await dialog.findByText("Enter a port from 1 to 65535.")).toBeTruthy()
  expect(saved()).toEqual([])
  type(dialog.getByLabelText("Port"), "9095")
  fireEvent.click(save)
  await vi.waitFor(() =>
    expect(saved()).toEqual([
      { body: { service: "PRIVATE", address: "zap.example.com", port: 9095 } },
    ]),
  )
})

it("warns before the calls go to a public server, and wants HTTPS", async () => {
  const dialog = await edit()
  expect(dialog.queryByText("The calls leave your network")).toBeNull()
  fireEvent.click(dialog.getByRole("radio", { name: /A public server/ }))
  expect(await dialog.findByText("The calls leave your network")).toBeTruthy()
  type(dialog.getByLabelText("Interactsh server"), "http://oast.example.com")
  const save = dialog.getByRole("button", { name: "Save callbacks" })
  fireEvent.click(save)
  expect(await dialog.findByText(/^Write https:/)).toBeTruthy()
  type(dialog.getByLabelText("Interactsh server"), "https://oast.example.com")
  fireEvent.click(save)
  // Without a token, the stored one is not touched.
  await vi.waitFor(() =>
    expect(saved()).toEqual([
      { body: { service: "PUBLIC", server: "https://oast.example.com" } },
    ]),
  )
})

it("turns the callbacks off without forgetting the address", async () => {
  callbacks = { ...notReady, problem: null, address: "zap.example.com", port: 9095 }
  const dialog = await edit()
  fireEvent.click(dialog.getByRole("radio", { name: /^Off/ }))
  fireEvent.click(dialog.getByRole("button", { name: "Save callbacks" }))
  await vi.waitFor(() => expect(saved()).toEqual([{ body: { service: "OFF" } }]))
})
