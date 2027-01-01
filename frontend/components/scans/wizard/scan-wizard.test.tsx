// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest"

import {
  completed,
  configuration,
  options,
  policy,
  policyRules,
  profile,
  project,
  scan,
  target,
  withBlocker,
} from "@/components/scans/scan-fixtures"
import { answer, completeDom, refusal, show } from "@/components/scans/scan-testing"
import { EditScanPage, NewScanPage } from "@/components/scans/wizard/scan-form-page"
import { ScanWizard } from "@/components/scans/wizard/scan-wizard"
import { http } from "@/lib/api/http"
import type {
  ApiOperations,
  Project,
  Scan,
  ScanIssue,
  Target,
} from "@/lib/api/models"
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
let notices: ScanIssue[]
let effective = configuration
let refused: Record<string, never>
let api: ApiOperations | null

/** The calls that change something, by the end of their path. */
const calls = (spy: typeof post | typeof patch = post) =>
  (spy.mock.calls as unknown as [string, { body?: unknown }][])
    .map(([path, init]) => ({ path: path.split("/scans").at(-1), body: init.body }))
    .filter(({ path }) => path !== "/preview" && path !== "/api-descriptions")

beforeAll(completeDom)
beforeEach(() => {
  shown = { project, target }
  issues = []
  notices = []
  effective = configuration
  refused = {}
  api = null
  router.push.mockClear()
  post.mockReset()
  patch.mockReset()
  get.mockReset()
  get.mockImplementation((async (path: string) => {
    if (path.endsWith("/auth-profiles")) return answer([profile])
    if (path.includes("/auth-profiles/")) return answer(profile)
    if (path.endsWith("/policies/{id}/rules")) return answer(policyRules)
    if (path.endsWith("/policies/{id}")) return answer(policy)
    if (path.endsWith("/policies")) return answer([policy])
    return answer(path.includes("targets") ? shown.target : shown.project)
  }) as never)
  post.mockImplementation((async (path: string) => {
    const end = path.split("/").at(-1)!
    if (refused[end]) return refused[end]
    if (end === "preview") {
      return answer({ configuration: effective, api, issues, notices })
    }
    if (end === "api-descriptions") return answer({ id: "f1", fileName: "shop.json" })
    return answer(scan)
  }) as never)
  patch.mockResolvedValue(answer(scan))
})
afterEach(cleanup)

function open(draft?: Scan, places = true, given = options) {
  show(
    <ScanWizard
      options={given}
      draft={draft}
      start={toScanValues(given, {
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
  open(undefined, true, withBlocker("POLICIES_STALE"))
  await heading("What do you want to scan?")
  for (const name of [/^Active/, /^Full/]) {
    const choice = screen.getByRole<HTMLButtonElement>("radio", { name })
    expect(choice.disabled).toBe(true)
  }
  expect(screen.getAllByText("Policies out of date")).toHaveLength(2)
  expect(screen.getByText(/^Active and Full cannot run/)).toBeTruthy()
})

/** Opens a picker of the form, and takes this option. */
async function pick(name: RegExp, option: RegExp) {
  fireEvent.click(await screen.findByRole("combobox", { name }))
  fireEvent.click(await screen.findByRole("option", { name: option }))
}
const titles = () =>
  within(screen.getByRole("list", { name: "Steps" }))
    .getAllByRole("button")
    .map(({ textContent }) => textContent)

it("shows the steps of the type, and no other", async () => {
  open()
  expect(titles()).toContain("Passive analysis")
  expect(titles()).not.toContain("Attack")
  fireEvent.click(screen.getByRole("radio", { name: /^Active/ }))
  await waitFor(() => expect(titles()).toContain("Attack"))
  expect(titles()).not.toContain("Passive analysis")
  fireEvent.click(screen.getByRole("radio", { name: /^Full/ }))
  await waitFor(() => expect(titles()).toHaveLength(6))
})

it("attacks with a policy, once someone holds the button", async () => {
  open()
  fireEvent.click(screen.getByRole("radio", { name: /^Active/ }))
  step("Attack")
  // Without a policy, there is nothing to attack with.
  await heading("What should ZAP try, and how hard?")
  step("Review")
  expect(await screen.findByText(/^Choose a policy: it says/)).toBeTruthy()
  await pick(/^Attack policy/, /Dev Standard/)
  expect(await screen.findByText("SQL Injection")).toBeTruthy()

  await review()
  fireEvent.click(screen.getByRole("checkbox", { name: /I am allowed to test/ }))
  fireEvent.click(await screen.findByRole("button", { name: "Start scan" }))
  const dialog = await screen.findByRole("alertdialog")
  expect(within(dialog).getByText(/^Attack with Active scan, /)).toBeTruthy()
  expect(calls()).toEqual([])
  fireEvent.click(
    within(dialog).getByRole("button", { name: "Hold to start the attack" }),
  )
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls()[0].body).toMatchObject({ type: "ACTIVE", policyId: "z1" })
  expect(calls().map(({ path }) => path)).toEqual(["", "/{id}/validate", "/{id}/start"])
})

it("changes a rule for this scan, and goes back to the policy", async () => {
  open()
  fireEvent.click(screen.getByRole("radio", { name: /^Active/ }))
  step("Attack")
  await pick(/^Attack policy/, /Dev Standard/)
  // The values of a preset are only to read.
  await screen.findByText("SQL Injection")
  expect(screen.queryByRole("switch", { name: "Run SQL Injection" })).toBeNull()
  fireEvent.click(screen.getAllByRole("button", { name: "Customise" }).at(-1)!)

  const run = await screen.findByRole("switch", { name: "Run SQL Injection" })
  fireEvent.click(run)
  const cross = screen.getByRole("switch", { name: /^Run Cross Site/ })
  fireEvent.click(cross)
  press("Save as draft")
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls()[0].body).toMatchObject({
    customization: {
      activeScan: {
        rules: [
          { pluginId: 40018, attackStrength: "MEDIUM", alertThreshold: "OFF" },
          { pluginId: 40012, attackStrength: "MEDIUM", alertThreshold: "MEDIUM" },
        ],
      },
    },
  })
})

it("signs in with a profile of the target", async () => {
  notices = [{ field: "clientSpider", message: "It is off." }]
  open()
  fireEvent.click(screen.getByRole("radio", { name: /^Signed in/ }))
  press(/^Next/)
  expect(await screen.findByText("Choose the profile that signs in.")).toBeTruthy()
  await pick(/^Authentication profile/, /Customer/)
  expect(await screen.findByText("alice@example.com")).toBeTruthy()
  const plan = screen.getByRole("list", { name: "Steps of the scan" })
  expect(within(plan).getByText("Sign in")).toBeTruthy()
  await review()
  expect(await screen.findByText("It is off.")).toBeTruthy()
  press("Save as draft")
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls()[0].body).toMatchObject({ type: "BASELINE", authProfileId: "a1" })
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
        policyId: null,
        authProfileId: null,
        apiImport: null,
        // Never without being asked for.
        autoAnalysis: null,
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

it("runs the AJAX spider once it is turned on", async () => {
  // What the API answers once it is on.
  effective = {
    ...configuration,
    ajaxSpider: { ...options.presets[1].settings.ajaxSpider, enabled: true },
  }
  open()
  press(/^Next/)
  await heading("How should ZAP find the pages?")
  fireEvent.click(screen.getAllByRole("button", { name: "Customise" })[0])
  const toggle = await screen.findByRole("switch", { name: "AJAX spider" })
  expect(toggle.getAttribute("aria-checked")).toBe("false")
  expect(screen.queryByText("Click through")).toBeNull()
  fireEvent.click(toggle)
  expect(await screen.findByRole("spinbutton", { name: /^Different pages/ })).toBeTruthy()
  expect(screen.getByText("Click through")).toBeTruthy()
})

const describeApi = async (kind: RegExp) => {
  press(/^Next/)
  await heading("How should ZAP find the pages?")
  fireEvent.click(screen.getByRole("radio", { name: kind }))
}
const chooseFile = (size = 10) => {
  const file = new File(["{}"], "shop.json")
  Object.defineProperty(file, "size", { value: size })
  fireEvent.change(screen.getByLabelText(/^File/), { target: { files: [file] } })
}

it("shows what a scan would call of an API, and what it would not", async () => {
  api = {
    title: "Shop",
    kept: 1,
    total: 2,
    operations: [
      { method: "GET", name: "/items", leftOut: null },
      { method: "POST", name: "/orders", leftOut: "WRITES" },
    ],
  }
  open()
  expect(screen.queryByText("Call the API")).toBeNull()
  await describeApi(/^OpenAPI/)
  expect(screen.getByText("Call the API")).toBeTruthy()
  chooseFile()
  expect(await screen.findByText("Shop: 1 of 2 operations called")).toBeTruthy()
  expect(screen.getByText("Changes data")).toBeTruthy()
  // Even when the rest of the form is not ready, this part alone is asked for.
  expect(post).toHaveBeenCalledWith(
    expect.stringContaining("/preview"),
    expect.objectContaining({
      body: {
        type: "DISCOVERY",
        preset: "FAST",
        apiImport: {
          format: "OPENAPI",
          address: null,
          descriptionId: "f1",
          allowWrites: false,
        },
      },
    }),
  )
  fireEvent.click(screen.getByRole("button", { name: "Remove shop.json" }))
  await waitFor(() => expect(screen.queryByText("Changes data")).toBeNull())
  press(/^Next/)
  expect(await screen.findByText("Choose the file.")).toBeTruthy()
})

it("says why a description was refused, next to it", async () => {
  open()
  await describeApi(/^OpenAPI/)
  chooseFile(5 * 1024 * 1024 + 1)
  expect(await screen.findByText("Choose a file of at most 5 MB.")).toBeTruthy()
  expect(post).not.toHaveBeenCalledWith(
    expect.stringContaining("/api-descriptions"),
    expect.anything(),
  )
  refused["api-descriptions"] = refusal(400, "VALIDATION_ERROR", "Invalid.", [
    { field: "content", messages: ["is not JSON or YAML"] },
  ])
  chooseFile()
  expect(await screen.findByText("This file is not JSON or YAML.")).toBeTruthy()
})

it("asks again before a scan that may change data", async () => {
  open()
  await describeApi(/^GraphQL/)
  expect(screen.getByText("Missing in ZAP")).toBeTruthy()
  expect(screen.queryByRole("radio", { name: /^A file/ })).toBeNull()
  const address = "https://shop.example.com/graphql"
  fireEvent.change(screen.getByLabelText(/^Address of the API/), {
    target: { value: address },
  })
  fireEvent.click(screen.getByRole("checkbox", { name: /^Also call the operations/ }))
  await review()
  fireEvent.click(screen.getByRole("checkbox", { name: /I am allowed to test/ }))
  const start = await screen.findByRole<HTMLButtonElement>("button", { name: /^Start/ })
  await waitFor(() => expect(start.disabled).toBe(false))
  fireEvent.click(start)
  expect(await screen.findByText(/^Call the whole API with/)).toBeTruthy()
  expect(calls()).toEqual([])
})

it("asks for the analysis of the findings, up to a maximum or not", async () => {
  open()
  const off = screen.getByRole("radio", { name: /^Off/ })
  expect(off.getAttribute("aria-checked")).toBe("true")
  expect(screen.queryByRole("spinbutton", { name: /^Maximum for this scan/ })).toBeNull()

  fireEvent.click(screen.getByRole("radio", { name: /^Up to a maximum/ }))
  const most = await screen.findByRole("spinbutton", { name: /^Maximum for this scan/ })
  fireEvent.change(most, { target: { value: "0" } })
  press(/^Next/)
  expect(await screen.findByText("From 1 to 500 findings.")).toBeTruthy()
  fireEvent.change(most, { target: { value: "5" } })
  await review()
  expect(screen.getByText("At most 5 findings")).toBeTruthy()
  press("Save as draft")
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls()[0].body).toMatchObject({ autoAnalysis: { maxFindings: 5 } })
})

it("offers no analysis for a scan that reports nothing", async () => {
  open()
  fireEvent.click(screen.getByRole("radio", { name: /^All findings/ }))
  fireEvent.click(screen.getByRole("radio", { name: /^Discovery/ }))
  await waitFor(() => expect(screen.queryByRole("radio", { name: /^All findings/ })).toBeNull())
  press("Save as draft")
  await waitFor(() => expect(router.push).toHaveBeenCalled())
  expect(calls()[0].body).toMatchObject({ type: "DISCOVERY", autoAnalysis: null })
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
