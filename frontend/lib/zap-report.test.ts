import { expect, it } from "vitest"

import { formatSize, readReport } from "@/lib/zap-report"

const file = (content: unknown) =>
  new Blob([typeof content === "string" ? content : JSON.stringify(content)])

it("counts the alerts of every site, one for each address", async () => {
  const report = {
    "@programName": "ZAP",
    "@version": "2.17.0",
    "@generated": "Fri, 25 Dec 2026 20:03:11",
    site: [
      {
        alerts: [
          { riskcode: "3", instances: [{ uri: "/a" }, { uri: "/b" }] },
          { riskcode: "0", instances: [{ uri: "/a" }] },
        ],
      },
      { alerts: [{ riskcode: "2", instances: [{ uri: "/c" }] }] },
    ],
  }
  expect(await readReport(file(report))).toEqual({
    version: "2.17.0",
    generatedAt: new Date("Fri, 25 Dec 2026 20:03:11").toISOString(),
    sites: 2,
    alerts: { high: 2, medium: 1, low: 0, informational: 1 },
  })
})

it("does without what ZAP may leave out", async () => {
  const report = { "@programName": "OWASP ZAP", "@generated": "soon", site: [] }
  expect(await readReport(file(report))).toMatchObject({
    version: null,
    generatedAt: null,
    sites: 0,
  })
})

it.each([
  "<html>",
  "",
  "null",
  { site: [] },
  { "@programName": "Another tool", site: [] },
  { "@programName": "ZAP", site: [{ alerts: [{ riskcode: "9", instances: [] }] }] },
])("does not take %j for a report", async (content) => {
  expect(await readReport(file(content))).toBeNull()
})

it("writes a size as people say it", () => {
  expect([10, 310_000, 2_500_000].map(formatSize)).toEqual(["1 KB", "303 KB", "2.4 MB"])
})
