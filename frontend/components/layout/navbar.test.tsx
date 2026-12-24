// @vitest-environment jsdom
import * as React from "react"
import { QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { Navbar } from "@/components/layout/navbar"
import { TooltipProvider } from "@/components/ui/tooltip"
import { NAV_SWITCH_ID, useNavLayout } from "@/hooks/use-nav-layout"
import { meQuery } from "@/lib/api/account"
import type { CurrentUser } from "@/lib/api/models"
import { createQueryClient } from "@/lib/api/query"

vi.mock("next/navigation", () => ({
  usePathname: () => "/zap/rules/r1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))
vi.mock("@/components/layout/dashboard-logo", () => ({ DashboardLogo: () => null }))

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal("ResizeObserver", class {
    observe() {}
    unobserve() {}
    disconnect() {}
  })
  vi.stubGlobal("matchMedia", () => ({ matches: false }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function open(role: CurrentUser["role"]) {
  const client = createQueryClient()
  client.setQueryData(meQuery.queryKey, { userId: "u1", role } as CurrentUser)
  render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <Navbar>tools</Navbar>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

it("shows the pages of the role, and which one is open", () => {
  open("VIEWER")
  expect(
    screen.getByRole("link", { name: "OWASP ZAP" }).getAttribute("aria-current"),
  ).toBe("page")
  expect(
    screen.getByRole("link", { name: "Projects" }).getAttribute("aria-current"),
  ).toBeNull()
  expect(screen.queryByRole("button", { name: "Administration" })).toBeNull()
})

it("keeps the pages of administrators in a menu", () => {
  open("ADMIN")
  expect(screen.queryByRole("link", { name: /Audit Logs/ })).toBeNull()
  fireEvent.click(screen.getByRole("button", { name: "Administration" }))
  expect(
    screen.getByRole("link", { name: /Audit Logs/ }).getAttribute("href"),
  ).toBe("/admin/audit-logs")
})

/** As the shell does: each layout has its own switch, and the page is the same. */
function Shell() {
  const [layout, setLayout] = useNavLayout()
  const [typed, setTyped] = React.useState("")
  const other = layout === "navbar" ? "sidebar" : "navbar"
  return (
    <>
      <button key={layout} id={NAV_SWITCH_ID} onClick={() => setLayout(other)}>
        To the {other}
      </button>
      <input value={typed} onChange={({ target }) => setTyped(target.value)} />
    </>
  )
}

it("moves the menu, remembers it, and keeps the page and the focus", () => {
  render(<Shell />)
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "draft" } })
  const before = screen.getByRole("button", { name: "To the navbar" })
  before.focus()
  fireEvent.click(before)

  const after = screen.getByRole("button", { name: "To the sidebar" })
  expect(document.activeElement).toBe(after)
  expect(localStorage.getItem("nav-layout")).toBe("navbar")
  expect(screen.getByRole<HTMLInputElement>("textbox").value).toBe("draft")
})

it("animates the move once at a time, where the browser can", async () => {
  let finish = () => {}
  const start = vi.fn((update: () => void) => {
    update()
    return {
      ready: Promise.reject(new Error("skipped")),
      finished: new Promise<void>((resolve) => (finish = resolve)),
    }
  })
  Object.assign(document, { startViewTransition: start })
  render(<Shell />)
  fireEvent.click(screen.getByRole("button", { name: "To the navbar" }))
  expect(document.documentElement.classList).toContain("nav-moving")
  // Pressed again too early.
  fireEvent.click(screen.getByRole("button", { name: "To the sidebar" }))
  expect(start).toHaveBeenCalledTimes(1)

  finish()
  await vi.waitFor(() =>
    expect(document.documentElement.classList).not.toContain("nav-moving"),
  )
  Reflect.deleteProperty(document, "startViewTransition")
})
