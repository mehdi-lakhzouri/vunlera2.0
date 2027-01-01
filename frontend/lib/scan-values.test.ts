import { expect, it } from "vitest"

import { completed, options, withBlocker } from "@/components/scans/scan-fixtures"
import type { Scan } from "@/lib/api/models"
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
  const { traditionalSpider, clientSpider, activeScan } = start.settings
  const attack = {
    ...custom({
      traditionalSpider: { ...traditionalSpider, enabled: false },
      clientSpider: { ...clientSpider, enabled: false },
      activeScan: { ...activeScan, inputs: [], threadCount: 21 },
    }),
    type: "ACTIVE" as const,
    policyId: "z1",
  }
  expect(mistakes(attack)).toEqual([
    "settings.traditionalSpider.enabled: Keep at least one spider: without it, there is nothing to look at.",
    "settings.activeScan.inputs: Choose at least one place to attack.",
    "settings.activeScan.threadCount: From 1 attack to 20 attacks.",
  ])
  expect(mistakes({ ...attack, type: "BASELINE" })).toHaveLength(1)
})

const apiFile = { id: "f1", format: "OPENAPI", targetId: "x", name: "shop.json" } as const

it("asks for the description of an API, from a file or an address", () => {
  const openApi = { ...start, apiFormat: "OPENAPI" } as const
  expect(mistakes(openApi)).toEqual(["apiFile: Choose the file."])
  expect(mistakes({ ...openApi, apiFile })).toEqual([])
  // A file of another target, or of another format, is not the one.
  for (const wrong of [{ targetId: "y" }, { format: "SOAP" as const }]) {
    expect(mistakes({ ...openApi, apiFile: { ...apiFile, ...wrong } })).toHaveLength(1)
  }
  const byAddress = { ...openApi, apiSource: "ADDRESS", apiAddress: "shop" } as const
  const message = "apiAddress: Enter an address that starts with http:// or https://."
  expect(mistakes(byAddress)).toEqual([message])
  // A GraphQL API has no file.
  expect(mistakes({ ...start, apiFormat: "GRAPHQL", apiFile })).toEqual([message])
})

it("sends one source of an API, and finds it again in a draft", () => {
  const sent = (values: Partial<ScanValues>) =>
    toScanBody({ ...start, ...values }, options).apiImport
  const address = "https://shop.example.com/graphql"
  expect(sent({ apiFile, apiAddress: address })).toBeNull()
  const fromFile = { apiFormat: "OPENAPI", apiFile, apiAddress: address } as const
  expect(sent(fromFile)).toEqual({
    format: "OPENAPI",
    address: null,
    descriptionId: "f1",
    allowWrites: false,
  })
  const graphql = {
    apiFormat: "GRAPHQL",
    apiFile,
    apiAddress: ` ${address} `,
    apiWrites: true,
  } as const
  const expected = {
    format: "GRAPHQL",
    address,
    descriptionId: null,
    allowWrites: true,
  } as const
  expect(sent(graphql)).toEqual(expected)

  const target = { id: "t1", label: "Shop" }
  const again = (apiImport: Scan["apiImport"]) =>
    toScanBody(
      toScanValues(options, { target, scan: { ...completed, apiImport } }),
      options,
    ).apiImport
  expect(again(expected)).toEqual(expected)
  const file = { ...expected, format: "SOAP", address: null, descriptionId: "f1" } as const
  expect(again(file)).toEqual(file)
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
  // A draft keeps its type, even when that type cannot run now.
  expect(toScanValues(withBlocker("POLICIES_STALE"), { scan: former }).type).toBe(
    "ACTIVE",
  )
  expect(toScanValues(options, { scan: former }).name).toBe("Nightly")
})
