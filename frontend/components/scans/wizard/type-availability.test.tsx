// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { SCAN_BLOCKERS } from "@/components/scans/scan-blockers"
import { options, withBlocker } from "@/components/scans/scan-fixtures"
import { answer, completeDom, show } from "@/components/scans/scan-testing"
import { NewScanPage } from "@/components/scans/wizard/scan-form-page"
import { TypeAvailability } from "@/components/scans/wizard/type-availability"
import { http } from "@/lib/api/http"
import type { ScanBlocker, ScanOptions } from "@/lib/api/models"

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  usePathname: () => "/scans/new",
  useSearchParams: () => new URLSearchParams(),
}))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")
let served: ScanOptions

beforeAll(completeDom)
beforeEach(() => {
  served = withBlocker("POLICIES_STALE")
  get.mockReset()
  post.mockReset()
  get.mockImplementation((async (path: string) =>
    answer(path.endsWith("/scan-options") ? served : [])) as never)
})
afterEach(cleanup)

/** The addresses that were called, in order. */
const pathsOf = (spy: typeof get | typeof post) =>
  (spy.mock.calls as unknown as [string][]).map(([path]) => path)

const synced = (status = "SUCCEEDED") =>
  answer({ status, message: null, added: 0, modified: 0, unavailable: 0 })
const active = () => screen.findByRole<HTMLButtonElement>("radio", { name: /^Active/ })

const BUTTONS: Partial<Record<ScanBlocker, string>> = {
  RULES_NOT_SYNCHRONIZED: "Synchronize the rules",
  POLICIES_NOT_SYNCHRONIZED: "Synchronize the policies",
  POLICIES_STALE: "Synchronize the policies",
}

it.each(Object.keys(SCAN_BLOCKERS) as ScanBlocker[])(
  "explains %s, and gives its fix to an administrator only",
  (code) => {
    const { title, fix } = SCAN_BLOCKERS[code]
    const { unmount } = show(<TypeAvailability options={withBlocker(code)} />, "ADMIN")
    expect(screen.getByText(`Active and Full cannot run: ${title}`)).toBeTruthy()
    if ("href" in fix) {
      const link = screen.getByRole("link", { name: fix.label })
      expect(link.getAttribute("href")).toBe(fix.href)
    } else {
      expect(screen.getByRole("button", { name: BUTTONS[code] })).toBeTruthy()
    }
    expect(screen.queryByText(/Ask an administrator/)).toBeNull()
    unmount()

    for (const role of ["PENTESTER", "VIEWER"] as const) {
      const shown = show(<TypeAvailability options={withBlocker(code)} />, role)
      expect(screen.getByText(/Ask an administrator/)).toBeTruthy()
      expect(screen.queryByRole("button")).toBeNull()
      expect(screen.queryByRole("link")).toBeNull()
      shown.unmount()
    }
  },
)

it("names the missing add-ons, once", () => {
  const blocked = withBlocker("ADD_ONS_MISSING", ["ACTIVE", "FULL"], ["ascanrules"])
  show(<TypeAvailability options={blocked} />, "ADMIN")
  expect(screen.getByText(/Missing: ascanrules\./)).toBeTruthy()
})

it("says nothing when every type can run", () => {
  show(<TypeAvailability options={options} />, "ADMIN")
  expect(screen.queryByRole("alert")).toBeNull()
})

it("opens the types after a synchronization, without a reload", async () => {
  post.mockImplementation((async () => {
    served = options
    return synced()
  }) as never)
  show(<NewScanPage />, "ADMIN")
  expect((await active()).disabled).toBe(true)
  fireEvent.click(screen.getByRole("button", { name: "Synchronize the policies" }))
  await vi.waitFor(async () => expect((await active()).disabled).toBe(false))
  expect(screen.queryByText(/cannot run/)).toBeNull()
  // The catalog, and nothing that would run or save a scan.
  expect(pathsOf(post)).toEqual(["/api/v1/zap/policies/sync"])
})

it("keeps them closed when the synchronization failed", async () => {
  post.mockResolvedValue(synced("FAILED"))
  show(<NewScanPage />, "ADMIN")
  fireEvent.click(
    await screen.findByRole("button", { name: "Synchronize the policies" }),
  )
  await vi.waitFor(() =>
    expect(pathsOf(get).filter((path) => path === "/api/v1/scan-options")).toHaveLength(
      2,
    ),
  )
  expect((await active()).disabled).toBe(true)
})
