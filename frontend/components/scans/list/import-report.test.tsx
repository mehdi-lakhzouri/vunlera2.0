// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import { ImportReport } from "@/components/scans/list/import-report"
import { completed, target } from "@/components/scans/scan-fixtures"
import { completeDom, show } from "@/components/scans/scan-testing"

const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock("next/navigation", () => ({ useRouter: () => router }))

const send = vi.fn<(request: Request) => Promise<Response>>()

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })

beforeAll(completeDom)
beforeEach(() => {
  router.push.mockClear()
  send.mockReset()
  vi.stubGlobal("fetch", send)
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  completeDom()
})

const choose = (file: File) =>
  fireEvent.change(screen.getByLabelText(/^Report/), { target: { files: [file] } })
const open = () => {
  show(<ImportReport target={target} />)
  fireEvent.click(screen.getByRole("button", { name: "Import a report" }))
}
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Import" }))

it("sends the file as it is, then opens the scan", async () => {
  send.mockResolvedValue(json(201, { data: completed, meta: {}, error: null }))
  open()
  const file = new File(['{"site":[]}'], "report.json", { type: "application/json" })
  choose(file)
  submit()
  await waitFor(() =>
    expect(router.push).toHaveBeenCalledWith("/projects/p1/targets/t1/scans/s1"),
  )
  const [request] = send.mock.calls[0]
  expect(new URL(request.url).pathname).toBe(
    "/api/v1/projects/p1/targets/t1/scans/import",
  )
  // The browser writes the boundary itself.
  expect(request.headers.get("Content-Type")).toMatch(
    /^multipart\/form-data; boundary=/,
  )
})

it("refuses a missing or an oversized report, without sending it", async () => {
  open()
  submit()
  expect(await screen.findByText("Choose the report.")).toBeTruthy()
  const file = new File(["{}"], "report.json")
  Object.defineProperty(file, "size", { value: 10 * 1024 * 1024 + 1 })
  choose(file)
  submit()
  expect(await screen.findByText("Choose a file of at most 10 MB.")).toBeTruthy()
  expect(send).not.toHaveBeenCalled()
})

it("says why the API refused the report, next to it", async () => {
  send.mockResolvedValue(
    json(400, {
      data: null,
      meta: {},
      error: {
        code: "VALIDATION_ERROR",
        message: "The request is not valid.",
        details: [
          {
            field: "report",
            messages: ["holds no alert inside the scope of the target"],
          },
        ],
      },
    }),
  )
  open()
  choose(new File(["{}"], "report.json"))
  submit()
  expect(await screen.findByText(/holds no alert inside the scope/)).toBeTruthy()
  expect(router.push).not.toHaveBeenCalled()
})
