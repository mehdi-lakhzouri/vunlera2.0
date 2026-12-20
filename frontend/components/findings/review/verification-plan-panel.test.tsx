// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { VerificationPlan } from "@/lib/scanning/types";
import { VerificationPlanPanel } from "./verification-plan-panel";

afterEach(cleanup);

function plan(overrides: Partial<VerificationPlan> = {}): VerificationPlan {
  return {
    publicId: "aivp_abc",
    artifactType: "MANUAL_STEPS",
    basis: "CLAIM_PROFILE",
    templateVersion: "vp-v1",
    templateCode: "RECORDED_RESPONSE",
    claimClass: "DETERMINISTIC_ASSERTION",
    settledBy: ["RECORDED_RESPONSE"],
    registryVersion: "ALERT_REF:10038-1@1:DETERMINISTIC_ASSERTION",
    stale: false,
    notice:
      "These steps follow from the published claim profile for this rule. Nothing here was executed and nothing in Vunlera can execute it; a person must perform every step.",
    steps: [
      {
        ordinal: 1,
        instruction: "Re-issue the GET request the scan recorded.",
        expectation: "You hold the complete response.",
        settles: "RECORDED_RESPONSE",
      },
    ],
    redactionCount: 0,
    planHash: "a".repeat(64),
    supersededAt: null,
    createdAt: "2026-07-24T10:00:00.000Z",
    ...overrides,
  };
}

describe("a plan never offers to run itself", () => {
  it("renders no button that could execute, send or replay", () => {
    // Invariant 6: Vunlera has no execution path. Doc 08's acceptance gate is
    // that no execution-capable affordance exists, and the UI is where one
    // would first appear as a helpful-looking "Try it" button.
    render(<VerificationPlanPanel plan={plan()} />);

    for (const label of [/^run$/i, /execute/i, /send/i, /replay/i, /try it/i]) {
      expect(screen.queryByRole("button", { name: label })).toBeNull();
    }
  });

  it("carries the inertness sentence from the artefact itself", () => {
    // Persisted on the row rather than composed here, so a copy, an export or a
    // screenshot takes it along.
    render(<VerificationPlanPanel plan={plan()} />);

    expect(
      screen.getByText(/nothing in Vunlera can execute it/i),
    ).toBeInTheDocument();
  });
});

describe("a plan admits how specific it is", () => {
  it("says plainly when it is generic", () => {
    // With 5 published claim profiles out of 185, this is the ordinary case. A
    // generic plan reading as tailored would mislead on nearly every finding.
    render(
      <VerificationPlanPanel plan={plan({ basis: "GENERIC", templateCode: "GENERIC" })} />,
    );

    expect(screen.getByText(/not specific to this rule/i)).toBeInTheDocument();
  });

  it("distinguishes rule-type grounding from a reviewed profile", () => {
    render(<VerificationPlanPanel plan={plan({ basis: "RULE_TYPE" })} />);

    expect(
      screen.getByText(/how to look, not what to look for/i),
    ).toBeInTheDocument();
  });

  it("names a reviewed profile as specific", () => {
    // The non-vacuity guard: without this, the two assertions above would pass
    // against a panel that called every plan generic.
    render(<VerificationPlanPanel plan={plan()} />);

    expect(screen.getByText(/Specific to this rule/i)).toBeInTheDocument();
  });
});

describe("staleness and redaction are surfaced, not swallowed", () => {
  it("warns that a stale plan is shown as it was", () => {
    render(<VerificationPlanPanel plan={plan({ stale: true })} />);

    expect(
      screen.getByText(/shown as it was rather than quietly rewritten/i),
    ).toBeInTheDocument();
  });

  it("says when values were withheld from the wording", () => {
    // An analyst reading a vaguer instruction deserves to know WHY it is vague:
    // something in this finding did not look safe to put in a sentence.
    render(<VerificationPlanPanel plan={plan({ redactionCount: 2 })} />);

    expect(screen.getByText(/2 values from this finding/i)).toBeInTheDocument();
  });
});

describe("a finding without a plan", () => {
  it("explains that a missing plan is a normal state", () => {
    render(<VerificationPlanPanel plan={null} />);

    expect(screen.getByText(/No verification plan yet/i)).toBeInTheDocument();
  });
});
