// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { MfaPolicy } from "@/components/settings/mfa-policy"
import { http } from "@/lib/api/http"
import { createQueryClient } from "@/lib/api/query"

const answer = (data: unknown) =>
  (async () => ({ data: { data, meta: {}, error: null }, response: new Response() })) as never
const get = vi.spyOn(http, "GET")
const patch = vi.spyOn(http, "PATCH")

beforeEach(() => {
  patch.mockReset()
  get.mockImplementation(
    answer([
      { role: "ADMIN", mfaRequired: true },
      { role: "PENTESTER", mfaRequired: true },
      { role: "VIEWER", mfaRequired: false },
    ]),
  )
  patch.mockImplementation(answer({}))
  render(
    <QueryClientProvider client={createQueryClient()}>
      <MfaPolicy />
    </QueryClientProvider>,
  )
})
afterEach(cleanup)

const toggle = async (name: string) =>
  fireEvent.click(
    await screen.findByRole("switch", {
      name: `Require a second factor for ${name}`,
    }),
  )

it("turns it on at once", async () => {
  await toggle("Viewer")
  await waitFor(() => expect(patch).toHaveBeenCalledOnce())
  expect(patch.mock.calls[0][1]).toEqual({
    params: { path: { role: "VIEWER" } },
    body: { mfaRequired: true },
  })
})

it("explains the risk before it turns it off", async () => {
  await toggle("Admin")
  expect(await screen.findByText("Turn off the second factor for Admin?")).toBeTruthy()
  expect(patch).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
  expect(patch).not.toHaveBeenCalled()
})
