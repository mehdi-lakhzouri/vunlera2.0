import { expect, it } from "vitest"

import { options } from "@/components/scans/scan-fixtures"
import {
  changesOf,
  customizationOf,
  formatSetting,
  limitOf,
  longestMinutes,
  SETTINGS,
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
  expect(longestMinutes(balanced)).toBe(20)
  expect(longestMinutes(fast)).toBe(7)
  expect(longestMinutes({ ...balanced, passiveScan: null })).toBe(10)
})

it("writes a value with its unit", () => {
  const of = (key: string) => SETTINGS.find((setting) => setting.key === key)!
  expect(formatSetting(of("maxParseSizeBytes"), 524_288)).toBe("512 KB")
  expect(formatSetting(of("browserCount"), 1)).toBe("1 window")
  expect(formatSetting(of("maxDurationMinutes"), 5)).toBe("5 min")
})
