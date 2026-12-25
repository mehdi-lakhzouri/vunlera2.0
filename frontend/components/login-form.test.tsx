// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest"

import { LoginForm } from "@/components/login-form"
import { http } from "@/lib/api/http"
import { createQueryClient } from "@/lib/api/query"
import { signIn } from "@/lib/auth/auth-client"

vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }))
vi.mock("@/components/auth/captcha", () => ({
  useCaptcha: () => ({
    widget: null,
    solve: (send: (token?: string) => unknown) => send(),
  }),
}))
beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  document.elementFromPoint ??= () => null
  vi.spyOn(http, "GET").mockRejectedValue(new Error("offline"))
})
afterEach(cleanup)
// input-otp never clears its timers, the last one after 50 ms. They need `window`.
afterAll(() => new Promise((resolve) => setTimeout(resolve, 60)))

it.each([false, true])("sends the choice to be remembered: %s", async (remember) => {
  const password = vi.spyOn(signIn, "password").mockReset().mockResolvedValue(true)
  render(
    <QueryClientProvider client={createQueryClient()}>
      <LoginForm />
    </QueryClientProvider>,
  )
  fireEvent.change(screen.getByLabelText("Email"), {
    target: { value: "alex@example.com" },
  })
  fireEvent.change(screen.getByLabelText("Password"), {
    target: { value: "a-test-password" },
  })
  if (remember) fireEvent.click(screen.getByRole("checkbox", { name: "Remember me" }))
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }))
  await waitFor(() => expect(password).toHaveBeenCalledOnce())
  expect(password.mock.calls[0][0]).toEqual({
    email: "alex@example.com",
    password: "a-test-password",
    rememberMe: remember,
  })
})
