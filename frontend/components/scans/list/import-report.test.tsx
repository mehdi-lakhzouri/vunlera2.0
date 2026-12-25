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

const REPORT = JSON.stringify({
  "@programName": "ZAP",
  "@version": "2.17.0",
  site: [{ alerts: [{ riskcode: "3", instances: [{ uri: "/" }, { uri: "/a" }] }] }],
})
const reportFile = (content = REPORT) =>
  new File([content], "report.json", { type: "application/json" })
const choose = (file: File) =>
  fireEvent.change(screen.getByLabelText(/^Report/), { target: { files: [file] } })
/** Somewhere on the page, not on the field. */
const drag = (
  type: "dragEnter" | "dragOver" | "dragLeave" | "drop",
  ...files: File[]
) => fireEvent[type](document.body, { dataTransfer: { types: ["Files"], files } })
const open = () => {
  show(<ImportReport target={target} />)
  fireEvent.click(screen.getByRole("button", { name: "Import a report" }))
}
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Import" }))

it("sends the file as it is, then opens the scan", async () => {
  send.mockResolvedValue(json(201, { data: completed, meta: {}, error: null }))
  open()
  choose(reportFile())
  await screen.findByText("report.json")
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
  const file = reportFile()
  Object.defineProperty(file, "size", { value: 10 * 1024 * 1024 + 1 })
  choose(file)
  // Said at once, without waiting for the button.
  expect(await screen.findByText("Choose a file of at most 10 MB.")).toBeTruthy()
  submit()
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
  choose(reportFile())
  await screen.findByText("report.json")
  submit()
  expect(await screen.findByText(/holds no alert inside the scope/)).toBeTruthy()
  expect(router.push).not.toHaveBeenCalled()
})

it("takes a file dropped anywhere, and shows what it holds", async () => {
  open()
  drag("dragEnter")
  expect(screen.getByText("Drop it anywhere")).toBeTruthy()
  drag("dragLeave")
  expect(screen.queryByText("Drop it anywhere")).toBeNull()
  drag("dragEnter")
  drag("drop", reportFile())
  const card = await screen.findByRole("status")
  expect(card.textContent).toContain("report.json")
  expect(card.textContent).toContain("ZAP 2.17.0")
  expect(card.textContent).toContain("2 alerts on 1 site")
  fireEvent.click(screen.getByRole("button", { name: "Remove report.json" }))
  await waitFor(() => expect(screen.queryByRole("status")).toBeNull())
  expect(document.activeElement).toBe(screen.getByLabelText(/^Report/))
})

it("never lets the browser open a dropped file, and takes one at a time", () => {
  open()
  // `fireEvent` is false when the default action was prevented.
  expect(drag("dragOver")).toBe(false)
  expect(drag("drop", reportFile(), reportFile())).toBe(false)
  expect(screen.getByText("One file at a time.")).toBeTruthy()
  // Some text, for a field.
  expect(
    fireEvent.drop(document.body, {
      dataTransfer: { types: ["text/plain"], files: [] },
    }),
  ).toBe(true)
})

it("says at once that a file is not a report of ZAP", async () => {
  open()
  choose(reportFile("<html>"))
  expect(
    await screen.findByText("This is not the Traditional JSON Report of ZAP."),
  ).toBeTruthy()
  submit()
  choose(reportFile())
  await waitFor(() => expect(screen.queryByText(/^This is not/)).toBeNull())
  expect(send).not.toHaveBeenCalled()
})
