// @vitest-environment jsdom
import { QueryClientProvider } from "@tanstack/react-query"
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { AuthProfiles } from "@/components/auth-profiles/auth-profiles"
import { TooltipProvider } from "@/components/ui/tooltip"
import { meQuery } from "@/lib/api/account"
import { http } from "@/lib/api/http"
import type {
  AuthCapabilities,
  AuthProfile,
  AuthTest,
  CurrentUser,
  Project,
  Target,
} from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"
import { METHOD_VALUES } from "@/lib/auth-profile-values"

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")
const put = vi.spyOn(http, "PUT")

const project = {
  id: "p1",
  name: "Audit",
  status: "ACTIVE",
  engagementStatus: "OPEN",
  isOwner: false,
  memberRole: "PENTESTER",
} as Project
const target = {
  id: "t1",
  projectId: "p1",
  name: "Shop",
  baseUrl: "https://shop.example.com",
  status: "ACTIVE",
  scopeStatus: "APPROVED",
  scope: {
    allowedOrigins: ["https://shop.example.com"],
    includePaths: ["/"],
    excludePaths: [],
  },
} as unknown as Target

const NOW = "2026-12-01T10:00:00.000Z"
const test: AuthTest = {
  id: "x1",
  profileId: "a1",
  profileRevision: 1,
  scopeRevision: 1,
  status: "SUCCEEDED",
  step: null,
  verdict: "FAILED",
  reason: "IDENTITY_MISMATCH",
  observations: {
    anonymous: {
      status: 200,
      loggedInText: false,
      loggedOutText: null,
      identityText: false,
    },
    authenticated: {
      status: 200,
      loggedInText: true,
      loggedOutText: null,
      identityText: false,
    },
    outOfScopeOrigins: [],
    usedAi: false,
    sessionClosed: false,
    zapCleaned: true,
  },
  cancelRequestedAt: null,
  requestedBy: null,
  createdAt: NOW,
  startedAt: NOW,
  finishedAt: NOW,
}
const base: AuthProfile = {
  id: "a1",
  projectId: "p1",
  targetId: "t1",
  name: "Customer",
  role: "customer",
  testIdentity: "Alice, test account",
  method: "BROWSER",
  configuration: {
    method: "BROWSER",
    loginUrl: "https://shop.example.com/login",
    waitSeconds: 5,
  },
  verification: {
    proofUrl: "https://shop.example.com/account",
    loggedInText: "My orders",
    loggedOutText: null,
    identityText: "alice",
    logoutUrl: null,
  },
  revision: 1,
  status: "NOT_TESTED",
  verifiedAt: null,
  hasCredentials: true,
  credentialsUpdatedAt: NOW,
  script: null,
  lastTest: null,
  enabled: true,
  archivedAt: null,
  deletedAt: null,
  createdBy: null,
  updatedBy: null,
  createdAt: NOW,
  updatedAt: NOW,
}

const answer = (data: unknown, total = 1) =>
  ({
    data: { data, meta: { pagination: { page: 1, limit: 10, total } } },
    response: new Response(),
  }) as never

let profile: AuthProfile
let capabilities: AuthCapabilities

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
})
beforeEach(() => {
  profile = base
  capabilities = {
    blockers: [],
    methods: METHOD_VALUES.map((method) => ({
      method,
      available: true,
      missingAddOns: [],
      blockers: [],
    })),
  }
  post.mockReset().mockImplementation(() => Promise.resolve(answer({})))
  put.mockReset().mockImplementation(() => Promise.resolve(answer({})))
  get.mockReset().mockImplementation(((path: string) =>
    Promise.resolve(
      path.endsWith("/capabilities")
        ? answer(capabilities)
        : path.endsWith("/tests")
          ? answer(profile.lastTest ? [profile.lastTest] : [])
          : path.endsWith("/script")
            ? answer({ ...profile.script, content: SCRIPT })
            : path.endsWith("/{id}")
              ? answer(profile)
              : answer([profile]),
    )) as never)
})
afterEach(cleanup)

const SCRIPT = JSON.stringify({
  statements: [
    { elementType: "ZestClientLaunch", url: "https://shop.example.com/login" },
  ],
})

function open(over: { project?: Partial<Project>; target?: Partial<Target> } = {}) {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, {
    userId: "u1",
    role: "PENTESTER",
  } as CurrentUser)
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <AuthProfiles
          project={{ ...project, ...over.project }}
          target={{ ...target, ...over.target }}
        />
      </TooltipProvider>
    </QueryClientProvider>,
  )
}
const openSheet = async () => {
  fireEvent.click(await screen.findByRole("button", { name: "Customer" }))
  return within(await screen.findByRole("dialog"))
}
const called = (spy: typeof post | typeof put, suffix: string) =>
  (spy.mock.calls as unknown as [string, unknown][]).filter(([path]) =>
    path.endsWith(suffix),
  )

it("starts a test from the panel", async () => {
  open()
  const sheet = await openSheet()
  const button = await sheet.findByRole("button", { name: "Test sign-in" })
  await vi.waitFor(() => expect(button).toHaveProperty("disabled", false))
  fireEvent.click(button)
  await vi.waitFor(() => expect(called(post, "/tests")).toHaveLength(1))
})

it("says why no test can run", async () => {
  capabilities.blockers = ["NETWORK_NOT_RESTRICTED"]
  open({
    project: { engagementStatus: "CLOSED" },
    target: { scopeStatus: "PENDING_APPROVAL" },
  })
  await screen.findByText("The network of ZAP is not limited")
  screen.getByText("The scope is not approved")
  screen.getByText("The testing period is over")
  // Not the settings of the installation, which only an administrator changes.
  expect(screen.queryByText(/ZAP_EGRESS_RESTRICTED/)).toBeNull()

  const sheet = await openSheet()
  expect(sheet.getByRole("button", { name: "Test sign-in" })).toHaveProperty(
    "disabled",
    true,
  )
  sheet.getByText("The scope is not approved.")
})

it("follows a running test and cancels it", async () => {
  profile = {
    ...base,
    status: "TESTING",
    lastTest: {
      ...test,
      status: "RUNNING",
      step: "SIGNING_IN",
      verdict: null,
      reason: null,
      observations: null,
    },
  }
  open()
  const sheet = await openSheet()
  expect(sheet.getByRole("status").textContent).toBe("Signing in, once…")
  fireEvent.click(sheet.getByRole("button", { name: "Cancel the test" }))
  await vi.waitFor(() => expect(called(post, "/cancel")).toHaveLength(1))
})

it("explains a failure, and does not take the status 200 for a proof", async () => {
  profile = { ...base, status: "FAILED", lastTest: test }
  open()
  const sheet = await openSheet()
  sheet.getByText("Signed in, but not as the expected account")
  sheet.getByText("HTTP status, not a proof")
  sheet.getByText(/did not close the session/)
})

it("replaces credentials without ever showing the saved ones", async () => {
  open()
  await openSheet()
  fireEvent.keyDown(screen.getByRole("button", { name: "Manage" }), {
    key: "Enter",
  })
  fireEvent.click(await screen.findByRole("menuitem", { name: /Replace/ }))
  const dialog = within(
    await screen.findByRole("dialog", { name: /Replace the credentials/ }),
  )
  expect(dialog.getByLabelText("User name")).toHaveProperty("value", "")
  fireEvent.change(dialog.getByLabelText("User name"), {
    target: { value: "alice" },
  })
  fireEvent.change(dialog.getByLabelText("Password"), {
    target: { value: "pw" },
  })
  fireEvent.click(dialog.getByRole("button", { name: "Save credentials" }))
  await dialog.findByText("Only an account made for tests can be used.")
  expect(put).not.toHaveBeenCalled()

  fireEvent.click(dialog.getByRole("checkbox"))
  fireEvent.click(dialog.getByRole("button", { name: "Save credentials" }))
  await vi.waitFor(() =>
    expect(called(put, "/credentials")[0][1]).toMatchObject({
      body: { username: "alice", password: "pw", dedicatedAccount: true },
    }),
  )
})

it("approves the script that was read", async () => {
  profile = {
    ...base,
    method: "AI_ASSISTED",
    configuration: {
      method: "AI_ASSISTED",
      loginUrl: "https://shop.example.com/login",
      waitSeconds: 5,
      hint: "",
    },
    script: {
      status: "PENDING_APPROVAL",
      hash: "ab".repeat(32),
      generatedAt: NOW,
      approvedAt: null,
      approvedBy: null,
    },
  }
  open()
  const sheet = await openSheet()
  fireEvent.mouseDown(sheet.getByRole("tab", { name: /Script/ }))
  await sheet.findByText("Open in Firefox")
  fireEvent.click(sheet.getByRole("button", { name: "Approve this script" }))
  await vi.waitFor(() =>
    expect(called(post, "/script/approve")[0][1]).toMatchObject({
      body: { hash: "ab".repeat(32) },
    }),
  )
})

it("only shows the profiles to a member who cannot change them", async () => {
  open({ project: { memberRole: "VIEWER" } })
  const sheet = await openSheet()
  expect(screen.queryByRole("button", { name: "New profile" })).toBeNull()
  expect(sheet.queryByRole("button", { name: "Test sign-in" })).toBeNull()
})
