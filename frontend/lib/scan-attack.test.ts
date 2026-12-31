import { expect, it } from "vitest"

import { options, policyRules } from "@/components/scans/scan-fixtures"
import { attackChanges, exceptionOf, levelsOf } from "@/lib/scan-attack"

const { activeScan } = options.presets[1].settings
const [injection, crossSite] = policyRules

it("follows the policy, then the scan, then the exception of a rule", () => {
  expect(levelsOf(injection, activeScan)).toEqual({
    attackStrength: "DEFAULT",
    alertThreshold: "DEFAULT",
    changed: false,
  })
  const stronger = { ...activeScan, attackStrength: "HIGH" as const }
  expect(levelsOf(injection, stronger).attackStrength).toBe("HIGH")
  // A general level does not turn on what the policy turns off.
  expect(levelsOf(crossSite, stronger)).toMatchObject({ alertThreshold: "OFF" })
  const own = {
    pluginId: crossSite.pluginId,
    attackStrength: "LOW" as const,
    alertThreshold: "HIGH" as const,
  }
  expect(levelsOf(crossSite, { ...stronger, rules: [own] })).toMatchObject({
    attackStrength: "LOW",
    alertThreshold: "HIGH",
    changed: true,
  })
})

it("leaves a Beta rule of the policy out until somebody chooses it", () => {
  const beta = { ...injection, maturity: "beta" }
  expect(levelsOf(beta, activeScan)).toMatchObject({ alertThreshold: "OFF", changed: false })
  const own = {
    pluginId: beta.pluginId,
    attackStrength: "LOW" as const,
    alertThreshold: "MEDIUM" as const,
  }
  expect(levelsOf(beta, { ...activeScan, rules: [own] })).toMatchObject({
    alertThreshold: "MEDIUM",
    changed: true,
  })
})

it("writes the level that ZAP hides as the API does", () => {
  expect(
    exceptionOf(1, { attackStrength: "INSANE", alertThreshold: "DEFAULT" }),
  ).toEqual({ pluginId: 1, attackStrength: "HIGH", alertThreshold: "MEDIUM" })
})

it("tells a person what an attack changes", () => {
  expect(attackChanges(activeScan, activeScan)).toEqual([])
  expect(
    attackChanges(
      {
        ...activeScan,
        inputs: ["COOKIES", "QUERY"],
        excludedParameters: [{ name: "token", location: "ANY" }],
        scanAllHeaders: true,
        attackStrength: "LOW",
      },
      activeScan,
    ),
  ).toEqual([
    {
      label: "Attack, what is attacked",
      from: "Address parameters, Forms and bodies, Raw bodies",
      to: "Address parameters, Cookies",
    },
    { label: "Attack, parameters left alone", from: "None", to: "token" },
    { label: "Attack, attack the headers everywhere", from: "Off", to: "On" },
    { label: "Attack, strength", from: "As in the policy", to: "Low" },
  ])
})
