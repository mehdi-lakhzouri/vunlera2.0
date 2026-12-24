// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"

import { PageTabs } from "@/components/shared/page-tabs"
import { ZAP_PAGE } from "@/lib/navigation"

const nav = vi.hoisted(() => ({ search: "", admin: true }))
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(nav.search),
}))
vi.mock("@/lib/auth/session", () => ({
  useSession: () => ({ can: () => nav.admin }),
}))

const show = () =>
  render(
    <PageTabs
      page={ZAP_PAGE}
      counts={{ rules: 192 }}
      panels={{ overview: "the overview", rules: "the rules", "add-ons": "the add-ons" }}
    />,
  )

beforeEach(() => {
  nav.search = ""
  nav.admin = true
})
afterEach(cleanup)

it("opens the first tab, and only mounts that one", () => {
  show()
  expect(screen.getByText("the overview")).toBeTruthy()
  expect(screen.queryByText("the rules")).toBeNull()
  expect(screen.getByRole("tab", { name: "Rules 192" })).toBeTruthy()
})

it("opens the tab of the address", () => {
  nav.search = "tab=rules"
  show()
  expect(screen.getByText("the rules")).toBeTruthy()
})

it("keeps the open tab in the address", () => {
  show()
  screen.getByRole("tab", { name: /Rules/ }).focus()
  expect(window.location.pathname + window.location.search).toBe("/zap?tab=rules")
})

it("falls back to the first tab when the asked one is not allowed", () => {
  nav.search = "tab=add-ons"
  nav.admin = false
  show()
  expect(screen.queryByRole("tab", { name: "Add-ons" })).toBeNull()
  expect(screen.getByText("the overview")).toBeTruthy()
})
