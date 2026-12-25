import { expect, it } from "vitest"

import { completed, options } from "@/components/scans/scan-fixtures"
import {
  scanSchema,
  toScanBody,
  toScanValues,
  type ScanValues,
} from "@/lib/scan-values"

const place = { id: "x", label: "X" }
const start = toScanValues(options, { project: place, target: place })
const custom = (settings: Partial<ScanValues["settings"]>): ScanValues => ({
  ...start,
  preset: "CUSTOM",
  settings: { ...start.settings, ...settings },
})
const mistakes = (values: ScanValues) =>
  scanSchema(options)
    .safeParse(values)
    .error?.issues.map(({ path, message }) => `${path.join(".")}: ${message}`) ?? []

it("asks where to scan, and nothing else", () => {
  expect(mistakes(start)).toEqual([])
  expect(mistakes({ ...start, project: null, target: null })).toEqual([
    "project: Choose a project.",
    "target: Choose a target.",
  ])
  expect(mistakes({ ...start, name: "a".repeat(121) })).toHaveLength(1)
})

it("checks a customization against the limits of the API", () => {
  const { traditionalSpider, clientSpider, passiveScan } = start.settings
  const wrong = custom({
    traditionalSpider: { ...traditionalSpider, maxDepth: 11 },
    passiveScan: { ...passiveScan, maxWaitMinutes: NaN },
  })
  expect(mistakes(wrong)).toEqual([
    "settings.traditionalSpider.maxDepth: From 1 link to 10 links.",
    "settings.passiveScan.maxWaitMinutes: From 1 min to 30 min.",
  ])
  // Neither the other presets nor a discovery use them.
  expect(mistakes({ ...wrong, preset: "FAST" })).toEqual([])
  expect(mistakes({ ...wrong, type: "DISCOVERY" })).toHaveLength(1)

  expect(
    mistakes(
      custom({
        traditionalSpider: { ...traditionalSpider, enabled: false },
        clientSpider: { ...clientSpider, enabled: false },
      }),
    )[0],
  ).toContain("Keep at least one spider")
})

it("asks what to attack with, and who signs in", () => {
  expect(mistakes({ ...start, type: "ACTIVE" })).toEqual([
    "policyId: Choose a policy: it says what the attack tries.",
  ])
  expect(mistakes({ ...start, access: "SIGNED_IN" })).toEqual([
    "authProfileId: Choose the profile that signs in.",
  ])
  const { traditionalSpider, activeScan } = start.settings
  const attack = {
    ...custom({
      traditionalSpider: { ...traditionalSpider, enabled: false },
      activeScan: { ...activeScan, inputs: [], threadCount: 21 },
    }),
    type: "ACTIVE" as const,
    policyId: "z1",
  }
  // The client spider is on, and an active scan does not run it.
  expect(mistakes(attack)).toEqual([
    "settings.traditionalSpider.enabled: Keep this spider: without it, there is nothing to attack.",
    "settings.activeScan.inputs: Choose at least one place to attack.",
    "settings.activeScan.threadCount: From 1 attack to 20 attacks.",
  ])
  expect(mistakes({ ...attack, type: "BASELINE" })).toEqual([])
})

it("sends a policy and a profile only when they serve", () => {
  const chosen = { ...start, policyId: "z1", authProfileId: "a1" }
  expect(toScanBody(chosen, options)).toMatchObject({
    policyId: null,
    authProfileId: null,
  })
  expect(
    toScanBody({ ...chosen, type: "FULL", access: "SIGNED_IN" }, options),
  ).toMatchObject({
    name: expect.stringMatching(/^Full scan, /) as string,
    policyId: "z1",
    authProfileId: "a1",
  })
})

it("names a scan that has no name, and customizes only when asked", () => {
  expect(toScanBody(start, options)).toMatchObject({
    name: expect.stringMatching(/^Baseline scan, /) as string,
    type: "BASELINE",
    preset: "BALANCED",
    customization: null,
  })
  expect(toScanBody(custom({}), options).customization).toEqual({})
})

it("copies the settings of a former scan, neither its name nor its type if it cannot run", () => {
  const settings = {
    ...start.settings,
    traditionalSpider: { ...start.settings.traditionalSpider, maxDepth: 9 },
  }
  const former = {
    ...completed,
    type: "ACTIVE" as const,
    preset: "CUSTOM" as const,
    policyId: "z1",
    authProfileId: "a1",
    customization: settings,
  }
  expect(toScanValues(options, { scan: former, copied: true })).toMatchObject({
    name: "",
    type: "ACTIVE",
    policyId: "z1",
    access: "SIGNED_IN",
    authProfileId: "a1",
    preset: "CUSTOM",
    settings,
    authorised: false,
  })
  const withoutAttack = {
    ...options,
    types: options.types.map((option) => ({
      ...option,
      canBeValidated: option.type !== "ACTIVE",
    })),
  }
  expect(toScanValues(withoutAttack, { scan: former }).type).toBe("BASELINE")
  expect(toScanValues(options, { scan: former }).name).toBe("Nightly")
})
