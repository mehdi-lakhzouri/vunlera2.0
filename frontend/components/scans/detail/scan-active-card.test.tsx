// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { ScanExecution } from "@/lib/api/types";
import { ScanActiveCard } from "./scan-active-card";

// This suite has multiple renders and the shared vitest setup does not enable
// RTL's automatic cleanup (no `globals`), so unmount explicitly between tests.
afterEach(cleanup);

/** Minimal ACTIVE execution; only the fields the card reads are meaningful. */
function scan(active: Partial<NonNullable<ScanExecution["activeScan"]>>) {
  return {
    status: "COMPLETED",
    activeScan: {
      profile: "VERSIONED_ACTIVE_SCAN",
      runtimeId: "17",
      candidateCount: 25,
      completedCandidates: 18,
      candidateMode: "URL",
      ...active,
    },
  } as unknown as ScanExecution;
}

const noop = () => undefined;

describe("ScanActiveCard coverage telemetry (M-01)", () => {
  it("surfaces partial coverage with the skipped reason breakdown", () => {
    render(
      <ScanActiveCard
        scan={scan({
          skippedCandidates: 7,
          attemptedCandidates: 25,
          skippedReasonCounts: [{ reason: "PRIME_FAILED", count: 7 }],
        })}
        busy={null}
        onPause={noop}
        onResume={noop}
      />,
    );

    expect(screen.getByText(/Partial coverage/i)).toBeTruthy();
    expect(screen.getByText(/18 executed/)).toBeTruthy();
    expect(screen.getByText(/7 skipped/)).toBeTruthy();
    expect(screen.getByText(/of 25 attempted/)).toBeTruthy();
    // Reason codes are humanised, and stay URL-free.
    expect(screen.getByText("Prime failed: 7")).toBeTruthy();
  });

  it("stays quiet when every candidate was executed", () => {
    render(
      <ScanActiveCard
        scan={scan({
          completedCandidates: 25,
          skippedCandidates: 0,
          attemptedCandidates: 25,
          skippedReasonCounts: [],
        })}
        busy={null}
        onPause={noop}
        onResume={noop}
      />,
    );

    expect(screen.queryByText(/Partial coverage/i)).toBeNull();
  });

  it("stays quiet for a legacy execution with no coverage telemetry", () => {
    render(
      <ScanActiveCard
        scan={scan({})}
        busy={null}
        onPause={noop}
        onResume={noop}
      />,
    );

    expect(screen.queryByText(/Partial coverage/i)).toBeNull();
  });
});
