// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import {
  completed,
  configuration,
  options,
  project,
  scan,
  target,
} from "@/components/scans/scan-fixtures"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { EditScanPage, NewScanPage } from "@/components/scans/wizard/scan-form-page"
import { ScanWizard } from "@/components/scans/wizard/scan-wizard"
import { http } from "@/lib/api/http"
import type { Project, Scan, ScanIssue, Target } from "@/lib/api/models"
import { toScanValues } from "@/lib/scan-values"

const router = vi.hoisted(() => ({ push: vi.fn() }))
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/scans/new",
  useSearchParams: () => new URLSearchParams(),
}))

const get = vi.spyOn(http, "GET")
const post = vi.spyOn(http, "POST")
const patch = vi.spyOn(http, "PATCH")

let shown: { project: Project; target: Target }
let issues: ScanIssue[]
let refused: Record<string, never>

/** The calls that change something, by the end of their path. */
const calls = (spy: typeof post | typeof patch = post) =>
  (spy.mock.calls as unknown as [string, { body?: unknown }][])
    .map(([path, init]) => ({ path: path.split("/scans").at(-1), body: init.body }))
    .filter(({ path }) => path !== "/preview")

beforeAll(completeDom)
beforeEach(() => {
  shown = { project, target }
  issues = []
  refused = {}
  router.push.mockClear()
  post.mockReset()
  patch.mockReset()
  get.mockReset()
  get.mockImplementation((async (path: string) =>
    answer(path.includes("targets") ? shown.target : shown.project)) as never)
  post.mockImplementation((async (path: string) => {
    const end = path.split("/").at(-1)!
    if (refused[end]) return refused[end]
    return answer(end === "preview" ? { configuration, issues } : scan)
  }) as never)
  patch.mockResolvedValue(answer(scan))
})
afterEach(cleanup)

function open(draft?: Scan, places = true) {
  show(
    <ScanWizard
      options={options}
      draft={draft}
      start={toScanValues(options, {
        project: places ? { id: "p1", label: "Audit" } : null,
        target: places ? { id: "t1", label: "Shop" } : null,
        scan: draft,
      })}
    />,
  )
}

const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }))
const step = (title: string) => press(new RegExp(`^${title}`))
const heading = (text: string) => screen.findByText(text)

async function review() {
  step("Review")
  await heading("Is this the scan you want?")
  await waitFor(() =>
    expect(
      screen.getByText("Review").closest("button")!.getAttribute("aria-current"),
    ).toBe("step"),
  )
}

it("explains the types that cannot run, without offering them", async () => {
  open()
  await heading("What do you want to scan?")
  for (const name of [/^Active/, /^Full/]) {
    const choice = screen.getByRole<HTMLButtonElement>("radio", { name })
    expect(choice.disabled).toBe(true)
  }
  expect(screen.getAllByText("Not available yet")).toHaveLength(2)
})

it("goes nowhere without a target", async () => {
  open(undefined, false)
  press(/^Next/)
  expect(await screen.findByText("Choose a target.")).toBeTruthy()
  expect(screen.getByText("Choose a project.")).toBeTruthy()
  expect(post).not.toHaveBeenCalled()
})

it("saves, validates and starts, in that order, once it is confirmed", async () => {
  open()
  await review()
  const start = await screen.findByRole("button", { name: "Start scan" })
  fireEvent.click(start)
  expect(await screen.findByText("Confirm this to go on.")).toBeTruthy()
  expect(calls()).toEqual([])

  fireEvent.click(screen.getByRole("checkbox", { name: /I am allowed to test/ }))
  fireEvent.click(start)
  await waitFor(() =>
    expect(router.push).toHaveBeenCalledWith("/projects/p1/targets/t1/scans/s1"),
  )
  expect(calls()).toEqual([
    {
      path: "",
      body: {
        name: expect.stringMatching(/^Baseline scan, /) as string,
        type: "BASELINE",
        preset: "BALANCED",
        customization: null,
      },
    },
    { path: "/{id}/validate", body: undefined },
    { path: "/{id}/start", body: undefined },
  ])
})

it("says that a scan is ready when ZAP refuses to start it", async () => {
  refused.start = refusal(409, "CONFLICT", "ZAP already runs a scan. Wait for its end.")
  open()
  await review()
  fireEvent.click(screen.getByRole("checkbox", { name: /I am allowed to test/ }))
  fireEvent.click(await screen.findByRole("button", { name: "Start scan" }))
  await waitFor(() => expect(router.push).toHaveBeenCalled())
})

it("keeps the form and the draft when the validation is refused", async () => {
  refused.validate = refusal(409, "ENGAGEMENT_NOT_OPEN", "The testing period is over.")
  open()
  await review()
  fireEvent.click(screen.getByRole("checkbox", { name: /I am allowed to test/ }))
  const start = await screen.findByRole("button", { name: "Start scan" })
  fireEvent.click(start)
  expect(await screen.findByText("The testing period is over.")).toBeTruthy()
  expect(router.push).not.toHaveBeenCalled()

  // The second attempt changes the draft of the first one.
  delete refused.validate
  fireEvent.click(start)
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls().filter(({ path }) => path === "")).toHaveLength(1)
  expect(calls(patch)).toHaveLength(1)
})

it("only saves a draft while something is missing", async () => {
  shown.target = { ...target, scopeStatus: "PENDING_APPROVAL" }
  issues = [{ field: "scope", message: "The scope is not approved." }]
  open()
  await review()
  expect(await screen.findByText("This scan cannot start yet")).toBeTruthy()
  expect(screen.queryByRole("button", { name: "Start scan" })).toBeNull()
  press("Save as draft")
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls().map(({ path }) => path)).toEqual([""])
})

it("checks a value against the limit of the API before the next step", async () => {
  open()
  press(/^Next/)
  await heading("How should ZAP find the pages?")
  // One for the discovery, one for the analysis, which stays mounted.
  fireEvent.click(screen.getAllByRole("button", { name: "Customise" })[0])
  const [depth] = await screen.findAllByRole("spinbutton", { name: /^Depth/ })
  fireEvent.change(depth, { target: { value: "40" } })
  press(/^Next/)
  expect(await screen.findByText("From 1 link to 10 links.")).toBeTruthy()

  fireEvent.change(depth, { target: { value: "8" } })
  await waitFor(() => expect(screen.queryByText("From 1 link to 10 links.")).toBeNull())
  press(/^Next/)
  await waitFor(() =>
    expect(
      screen
        .getByText("Passive analysis", { selector: "button span" })
        .closest("button")!
        .getAttribute("aria-current"),
    ).toBe("step"),
  )
  press("Save as draft")
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls()[0].body).toMatchObject({
    preset: "CUSTOM",
    customization: { traditionalSpider: { maxDepth: 8 } },
  })
})

it("saves a draft again on its target", async () => {
  const draft: Scan = {
    ...completed,
    status: "DRAFT",
    name: "Half done",
    effectiveConfiguration: null,
  }
  open(draft)
  const target = screen.getByRole<HTMLButtonElement>("combobox", { name: /^Target/ })
  expect(target.disabled).toBe(true)
  press("Save as draft")
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls()).toEqual([])
  expect(calls(patch)[0].body).toMatchObject({ name: "Half done" })
})

it("lets a reader look, not save", async () => {
  shown.project = { ...project, memberRole: "VIEWER" }
  open()
  expect(await screen.findByText("You can read this project, not scan it")).toBeTruthy()
  const save = screen.getByRole<HTMLButtonElement>("button", { name: "Save as draft" })
  expect(save.disabled).toBe(true)
  // The preview is refused to a reader: it is not even asked for.
  expect(post).not.toHaveBeenCalled()
})

it("shows no form to a reader who types its address", async () => {
  show(<NewScanPage />, "VIEWER")
  expect(
    await screen.findByText("You can read the scans, not prepare them"),
  ).toBeTruthy()
  cleanup()

  shown = { project: { ...project, isOwner: false, memberRole: "VIEWER" }, target }
  get.mockImplementation((async (path: string) => {
    if (path.endsWith("/scan-options")) return answer(options)
    if (path.includes("/scans/")) return answer(scan)
    return answer(path.includes("targets") ? shown.target : shown.project)
  }) as never)
  show(<EditScanPage projectId="p1" targetId="t1" id="s1" />)
  expect(
    await screen.findByText("You can read the scans, not prepare them"),
  ).toBeTruthy()
  expect(screen.queryByRole("button", { name: /Save as draft/ })).toBeNull()
})

it("sums up what will run, from the choices", async () => {
  open()
  const plan = screen.getByRole("list", { name: "Steps of the scan" })
  expect(within(plan).getAllByRole("listitem")).toHaveLength(6)
  expect(screen.getByText("20 min")).toBeTruthy()
  fireEvent.click(screen.getByRole("radio", { name: /^Discovery/ }))
  await waitFor(() => expect(within(plan).queryByText("Analyse")).toBeNull())
  expect(screen.getByText("10 min")).toBeTruthy()
})
