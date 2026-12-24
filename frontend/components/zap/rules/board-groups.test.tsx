import { expect, it } from "vitest"

import {
  columnsOf,
  lanesOf,
  shortName,
  stacksOf,
} from "@/components/zap/rules/board-groups"
import type { ZapRuleItem } from "@/lib/api/models"

const rule = (values: Partial<ZapRuleItem>) =>
  ({
    pluginId: 1,
    alertRef: "1",
    name: "A",
    pluginName: "A",
    ruleType: "ACTIVE",
    risk: "HIGH",
    maturity: "release",
    addOnId: "ascanrules",
    ...values,
  }) as ZapRuleItem

const rules = [
  rule({ pluginId: 1 }),
  rule({ pluginId: 2, risk: null, ruleType: "PASSIVE", addOnId: null }),
  rule({ pluginId: 3, risk: "LOW", maturity: "beta", addOnId: "pscanrules" }),
]
const sizes = (groups: { label: string; rules: ZapRuleItem[] }[]) =>
  groups.map(({ label, rules }) => [label, rules.length])

it("puts every rule in one column, whatever the grouping", () => {
  expect(sizes(columnsOf(rules, "risk"))).toEqual([
    ["High", 1],
    ["Medium", 0],
    ["Low", 1],
    ["Informational", 0],
    ["Not rated", 1],
  ])
  expect(sizes(columnsOf(rules, "type"))).toEqual([
    ["Active", 2],
    ["Passive", 1],
  ])
  expect(sizes(columnsOf(rules, "maturity"))).toEqual([
    ["Release", 2],
    ["Beta", 1],
    ["Alpha", 0],
  ])
  // What ZAP leaves empty comes last.
  expect(sizes(columnsOf(rules, "addOn"))).toEqual([
    ["ascanrules", 1],
    ["pscanrules", 1],
    ["Not given", 1],
  ])
})

it("cuts a column by what it does not say, without empty parts", () => {
  expect(sizes(lanesOf(rules, "risk"))).toEqual([
    ["Active", 2],
    ["Passive", 1],
  ])
  expect(sizes(lanesOf(rules, "type")).map(([label]) => label)).toEqual([
    "High",
    "Low",
    "Not rated",
  ])
})

it("stacks the alerts of a scan rule in the order of their references", () => {
  const stacks = stacksOf([
    rule({ pluginId: 7, alertRef: "7-10", pluginName: "Zeta" }),
    rule({ pluginId: 7, alertRef: "7-9", pluginName: "Zeta" }),
    rule({ pluginId: 8, alertRef: "8", name: "Beta" }),
  ])
  expect(stacks.map((stack) => stack.map(({ alertRef }) => alertRef))).toEqual([
    ["8"],
    ["7-9", "7-10"],
  ])
})

it.each([
  ["Hash Disclosure", "Hash Disclosure - MD5 Crypt", "MD5 Crypt"],
  ["CSP", "CSP: Wildcard Directive", "Wildcard Directive"],
  ["Log4Shell", "Log4Shell (CVE-2021-44228)", "CVE-2021-44228"],
  ["Viewstate", "Emails Found in the Viewstate", "Emails Found in the Viewstate"],
  ["Path Traversal", "Path Traversal", undefined],
])("in the stack of %s, %s is %s", (pluginName, name, expected) => {
  expect(shortName(rule({ pluginName, name }))).toBe(expected)
})
