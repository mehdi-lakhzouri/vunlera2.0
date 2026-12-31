import { expect, it } from "vitest"

import { options } from "@/components/scans/scan-fixtures"
import {
  changesOf,
  customizationOf,
  formatSetting,
  limitOf,
  longestMinutes,
  partsOf,
  sectionsOf,
  SETTINGS,
  settingText,
} from "@/lib/scan-settings"

const [fast, balanced] = options.presets.map(({ settings }) => settings)
const deeper = {
  ...balanced,
  traditionalSpider: { ...balanced.traditionalSpider, maxDepth: 8 },
  passiveScan: {
    ...balanced.passiveScan,
    rules: [{ pluginId: 10038, alertThreshold: "OFF" as const }],
  },
}

it("knows the limits of every parameter that it shows", () => {
  const missing = SETTINGS.filter((setting) => !limitOf(options.limits, setting))
  expect(missing).toEqual([])
})

it("sends only what differs from the preset", () => {
  expect(customizationOf(balanced, balanced, "BASELINE")).toEqual({})
  expect(customizationOf(deeper, balanced, "BASELINE")).toEqual({
    traditionalSpider: { maxDepth: 8 },
    passiveScan: { rules: deeper.passiveScan.rules },
  })
  // The API refuses the analysis of a discovery.
  expect(customizationOf(deeper, balanced, "DISCOVERY")).toEqual({
    traditionalSpider: { maxDepth: 8 },
  })
})

it("tells a person the same differences", () => {
  expect(changesOf(balanced, balanced)).toEqual([])
  expect(changesOf(deeper, balanced)).toEqual([
    { label: "Traditional spider, depth", from: "5 links", to: "8 links" },
    { label: "Rules with their own sensitivity", from: "None", to: "1" },
  ])
  // The numbers of a spider that is off say nothing.
  expect(
    changesOf(
      {
        ...balanced,
        clientSpider: { ...balanced.clientSpider, enabled: false, maxDepth: 1 },
      },
      balanced,
    ),
  ).toEqual([{ label: "Client spider", from: "On", to: "Off" }])
})

it("adds up the limits of the steps that run", () => {
  expect(longestMinutes(partsOf(balanced, "BASELINE"))).toBe(20)
  expect(longestMinutes(partsOf(fast, "BASELINE"))).toBe(7)
  expect(longestMinutes(partsOf(balanced, "DISCOVERY"))).toBe(10)
  // Without the analysis, and not the time of one rule.
  expect(longestMinutes(partsOf(balanced, "ACTIVE"))).toBe(40)
  expect(longestMinutes(partsOf(balanced, "FULL"))).toBe(50)
})

it("customizes an attack, whatever the order of its lists", () => {
  const { activeScan } = balanced
  const reordered = {
    ...balanced,
    activeScan: { ...activeScan, inputs: activeScan.inputs.toReversed() },
  }
  expect(customizationOf(reordered, balanced, "ACTIVE")).toEqual({})
  const slower = {
    ...deeper,
    activeScan: { ...activeScan, requestsPerSecond: 5, inputs: ["QUERY" as const] },
  }
  // An active scan has no analysis: its settings would be refused.
  expect(customizationOf(slower, balanced, "ACTIVE")).toEqual({
    traditionalSpider: { maxDepth: 8 },
    activeScan: { requestsPerSecond: 5, inputs: ["QUERY"] },
  })
  expect(customizationOf(slower, balanced, "BASELINE")).not.toHaveProperty("activeScan")
  expect(changesOf(partsOf(slower, "ACTIVE"), balanced)).toContainEqual({
    label: "Attack, requests per second",
    from: "No limit",
    to: "5 per s",
  })
})

it("says what each type of scan does", () => {
  expect(sectionsOf("DISCOVERY")).toEqual([
    "traditionalSpider",
    "clientSpider",
    "ajaxSpider",
  ])
  expect(sectionsOf("ACTIVE")).toEqual([
    "traditionalSpider",
    "clientSpider",
    "ajaxSpider",
    "activeScan",
  ])
  expect(sectionsOf("FULL")).toHaveLength(5)
  const rate = SETTINGS.find(({ key }) => key === "requestsPerSecond")!
  expect(settingText(balanced, rate)).toBe("No limit")
  expect(settingText(partsOf(balanced, "BASELINE"), rate)).toBeUndefined()
})

it("writes a value with its unit", () => {
  const of = (key: string) => SETTINGS.find((setting) => setting.key === key)!
  expect(formatSetting(of("maxParseSizeBytes"), 524_288)).toBe("512 KB")
  expect(formatSetting(of("browserCount"), 1)).toBe("1 window")
  expect(formatSetting(of("maxDurationMinutes"), 5)).toBe("5 min")
})
