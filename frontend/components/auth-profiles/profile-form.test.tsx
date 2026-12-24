// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { AuthProfileForm } from "@/components/auth-profiles/profile-form"
import { TooltipProvider } from "@/components/ui/tooltip"
import { meQuery } from "@/lib/api/account"
import { ApiError } from "@/lib/api/errors"
import type {
  AuthCapabilities,
  AuthProfile,
  CurrentUser,
  Target,
} from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"
import { METHOD_VALUES } from "@/lib/auth-profile-values"

const SHOP = "http://192.0.2.10:3001"
const target = {
  id: "t1",
  projectId: "p1",
  name: "Shop",
  baseUrl: SHOP,
  scope: { allowedOrigins: [SHOP], includePaths: ["/"], excludePaths: [] },
} as unknown as Target

const onSubmit = vi.fn()
const onClose = vi.fn()

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})
beforeEach(() => {
  onSubmit.mockReset().mockResolvedValue({})
  onClose.mockReset()
})
afterEach(cleanup)

function open(over: Partial<AuthCapabilities> = {}, profile?: AuthProfile) {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, {
    userId: "u1",
    role: "PENTESTER",
  } as CurrentUser)
  const capabilities: AuthCapabilities = {
    blockers: [],
    methods: METHOD_VALUES.map((method) => ({
      method,
      available: true,
      missingAddOns: [],
      blockers: [],
    })),
    ...over,
  }
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <AuthProfileForm
          {...{ target, profile, capabilities, onSubmit, onClose }}
        />
      </TooltipProvider>
    </QueryClientProvider>
  )
}

const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }))
const choose = (name: RegExp) =>
  fireEvent.click(screen.getByRole("radio", { name }))
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
const reach = (step: string) =>
  vi.waitFor(() =>
    expect(document.querySelector("[aria-current=step]")?.textContent).toBe(step)
  )

async function fillJson() {
  choose(/JSON API/)
  click("Next")
  await reach("Sign-in")
  type("Login address", `${SHOP}/rest/user/login`)
  type("JSON to send", '{"email": "{%username%}", "password": "{%password%}"}')
  choose(/In the answer/)
  type("Path of the token", "authentication.token")
  click("Next")
  await reach("Proof")
  type("A page that needs an account", "/rest/basket/6")
  type("Text seen only when signed in", '"status":"success"')
  click("Next")
  await reach("Account")
}

it("creates a profile step by step, from paths", async () => {
  open()
  await fillJson()
  type("Name of the profile", "Customer")
  type("Its role in the application", "customer")
  type("Whose account it is", "Alice")
  screen.getByText("What a test will do")
  expect(onSubmit).not.toHaveBeenCalled()

  click("Create profile")
  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({
      configuration: {
        method: "JSON",
        loginUrl: `${SHOP}/rest/user/login`,
        requestBody: '{"email": "{%username%}", "password": "{%password%}"}',
        tokenPath: "authentication.token",
        tokenHeader: "Authorization",
        tokenPrefix: "Bearer ",
      },
      verification: expect.objectContaining({
        proofUrl: `${SHOP}/rest/basket/6`,
        logoutUrl: null,
      }),
    })
  )
})

it("checks a step when it is left, and only that one", async () => {
  open()
  click("Next")
  await reach("Sign-in")
  expect(screen.queryByRole("alert")).toBeNull()

  click("Next")
  await screen.findByText(/starting with \//)
  await reach("Sign-in")
  const page = screen.getByLabelText("Login page")
  await vi.waitFor(() => expect(document.activeElement).toBe(page))

  // The message leaves as soon as the value is right.
  type("Login page", "/login")
  await vi.waitFor(() => expect(screen.queryByRole("alert")).toBeNull())
  click("Next")
  await reach("Proof")
  expect(screen.queryByRole("alert")).toBeNull()
})

it("cannot jump over a step that has a mistake", async () => {
  open()
  click("Account")
  await screen.findByText(/starting with \//)
  await reach("Sign-in")
})

it("puts the placeholder where the text is selected", () => {
  open()
  choose(/JSON API/)
  const area = screen.getByLabelText<HTMLTextAreaElement>("JSON to send")
  type("JSON to send", '{"email": "alice", "password": "{%password%}"}')
  area.setSelectionRange(11, 16)
  // Its step is not on screen, hence not reachable by its role.
  fireEvent.click(screen.getByText("User name", { selector: "button" }))
  expect(area.value).toBe('{"email": "{%username%}", "password": "{%password%}"}')
})

it("returns to the step that the API refused, and opens its options", async () => {
  onSubmit.mockRejectedValue(
    new ApiError("VALIDATION_ERROR", "Invalid", 400, {
      details: [
        { field: "verification.identityText", messages: ["Too common."] },
      ],
    })
  )
  open()
  await fillJson()
  type("Name of the profile", "Customer")
  type("Its role in the application", "customer")
  type("Whose account it is", "Alice")
  click("Create profile")
  await screen.findByText("Too common.")
  await reach("Proof")
  screen.getByLabelText("Text that names the account")
  expect(onClose).not.toHaveBeenCalled()
})

it("does not blame ZAP for the setup of Vunlera", () => {
  open({ blockers: ["ZAP_NOT_SECURE", "NETWORK_NOT_RESTRICTED"] })
  screen.getByText("You can save the profile now, and test it later")
  screen.getByText("The link to ZAP is not encrypted")
  screen.getByText("The network of ZAP is not limited")
  expect(screen.queryByText(/cannot be tested yet/)).toBeNull()
})

it("says what a method lacks", () => {
  open({
    methods: METHOD_VALUES.map((method) => ({
      method,
      available: method !== "AI_ASSISTED",
      missingAddOns: method === "AI_ASSISTED" ? ["llm"] : [],
      blockers: method === "AI_ASSISTED" ? ["MISSING_ADD_ONS"] : [],
    })),
  })
  choose(/AI assisted/)
  screen.getByText("AI assisted cannot be tested yet")
  screen.getByText(/ZAP lacks these add-ons: llm/)
})

it("saves an existing profile from any step, and warns on each", async () => {
  open({}, {
    id: "a1",
    name: "Customer",
    role: "customer",
    testIdentity: "Alice",
    method: "BROWSER",
    configuration: {
      method: "BROWSER",
      loginUrl: `${SHOP}/login`,
      waitSeconds: 5,
    },
    verification: {
      proofUrl: `${SHOP}/account`,
      loggedInText: "My orders",
      loggedOutText: null,
      identityText: null,
      logoutUrl: null,
    },
    hasCredentials: true,
    script: null,
  } as unknown as AuthProfile)
  choose(/Manual session/)
  screen.getByText("Saving also removes something")
  expect(screen.queryByLabelText("Session cookies")).toBeNull()
  click("Save changes")
  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
  expect(onSubmit.mock.calls[0][0]).toMatchObject({
    configuration: { method: "MANUAL" },
    verification: { proofUrl: `${SHOP}/account` },
  })
})
