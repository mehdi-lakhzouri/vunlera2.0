import { expect, it } from "vitest"

import {
  completed,
  configuration,
  scan,
  summary,
} from "@/components/scans/scan-fixtures"
import {
  formatDuration,
  hasEnded,
  newScanHref,
  statusOf,
  stepsOf,
} from "@/components/scans/scan-meta"

it("never calls complete a scan that left something out", () => {
  expect(statusOf(completed)).toBe("COMPLETED")
  expect(statusOf({ ...completed, summary: { ...summary, partial: true } })).toBe(
    "PARTIAL",
  )
  expect(statusOf({ status: "FAILED", summary: { ...summary, partial: true } })).toBe(
    "FAILED",
  )
})

it("knows which statuses are over", () => {
  const over = (
    [
      "DRAFT",
      "READY",
      "QUEUED",
      "RUNNING",
      "CANCEL_REQUESTED",
      "COMPLETED",
      "FAILED",
      "CANCELLED",
      "TIMEOUT",
    ] as const
  ).filter((status) => hasEnded({ ...scan, status }))
  expect(over).toEqual(["COMPLETED", "FAILED", "CANCELLED", "TIMEOUT"])
})

it("lists the steps that a configuration goes through", () => {
  expect(stepsOf(configuration)).toEqual([
    "PREPARING",
    "CLIENT_SPIDER",
    "TRADITIONAL_SPIDER",
    "PASSIVE_SCAN",
    "COLLECTING",
    "CLEANING",
  ])
  expect(stepsOf({ ...configuration, clientSpider: null, passiveScan: null })).toEqual([
    "PREPARING",
    "TRADITIONAL_SPIDER",
    "COLLECTING",
    "CLEANING",
  ])
  const clicking = { ...configuration, ajaxSpider: { enabled: true } }
  expect(stepsOf(clicking).slice(1, 4)).toEqual([
    "CLIENT_SPIDER",
    "AJAX_SPIDER",
    "TRADITIONAL_SPIDER",
  ])
})

it("writes durations and addresses", () => {
  expect([42, 185, 4320].map(formatDuration)).toEqual([
    "42 s",
    "3 min 05 s",
    "1 h 12 min",
  ])
  expect(newScanHref()).toBe("/scans/new")
  expect(newScanHref({ projectId: "p1", targetId: "t1", from: "s1" })).toBe(
    "/scans/new?project=p1&target=t1&from=s1",
  )
})
