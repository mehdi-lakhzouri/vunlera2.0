import { describe, expect, it } from "vitest";
import {
  agreementWith,
  isOverride,
  validateDecision,
} from "./analyst-decision";

/**
 * These rules exist twice — here and in the backend's
 * `analyst-decision.domain.ts` — so the analyst learns a rationale is required
 * before submitting rather than after. This suite is what keeps the mirror
 * honest; the backend is still authoritative and re-checks everything.
 */

describe("agreement is null when there is nothing to agree with", () => {
  it("returns null when the AI never ran", () => {
    // NOT false. "The analyst disagreed" and "the AI said nothing" are
    // different facts, and a metrics query that conflates them reports the
    // second as the first — inflating the override rate with findings the AI
    // never saw.
    expect(agreementWith("CONFIRMED_TRUE_POSITIVE", null)).toBeNull();
  });

  it("returns null against an INCONCLUSIVE verdict", () => {
    // An abstention asserts nothing, so nothing can contradict it.
    expect(agreementWith("CONFIRMED_TRUE_POSITIVE", "INCONCLUSIVE")).toBeNull();
    expect(agreementWith("CONFIRMED_FALSE_POSITIVE", "INCONCLUSIVE")).toBeNull();
  });

  it("returns null for decisions that answer a different question", () => {
    // "Real, but not applicable to us" neither confirms nor contradicts a
    // TRUE_POSITIVE — it accepts the finding and declines the consequence.
    expect(agreementWith("NOT_APPLICABLE", "TRUE_POSITIVE")).toBeNull();
    expect(agreementWith("NEEDS_MORE_EVIDENCE", "TRUE_POSITIVE")).toBeNull();
    expect(agreementWith("INCONCLUSIVE", "FALSE_POSITIVE")).toBeNull();
  });
});

describe("agreement on the two directional pairs", () => {
  it("agrees when both say real", () => {
    expect(agreementWith("CONFIRMED_TRUE_POSITIVE", "TRUE_POSITIVE")).toBe(true);
  });

  it("agrees when both say not real", () => {
    expect(agreementWith("CONFIRMED_FALSE_POSITIVE", "FALSE_POSITIVE")).toBe(
      true,
    );
  });

  it("disagrees when they point opposite ways", () => {
    expect(agreementWith("CONFIRMED_FALSE_POSITIVE", "TRUE_POSITIVE")).toBe(
      false,
    );
    expect(agreementWith("CONFIRMED_TRUE_POSITIVE", "FALSE_POSITIVE")).toBe(
      false,
    );
  });

  it("treats only a direct contradiction as an override", () => {
    expect(isOverride("CONFIRMED_FALSE_POSITIVE", "TRUE_POSITIVE")).toBe(true);
    expect(isOverride("NOT_APPLICABLE", "TRUE_POSITIVE")).toBe(false);
    expect(isOverride("CONFIRMED_TRUE_POSITIVE", null)).toBe(false);
  });
});

describe("what the form refuses to submit", () => {
  it("requires a rationale when contradicting the AI", () => {
    // The disagreement is the most useful thing this form collects, and it is
    // worth nothing without the reason.
    expect(
      validateDecision({
        decision: "CONFIRMED_FALSE_POSITIVE",
        rationale: null,
        overrideReason: null,
        aiVerdict: "TRUE_POSITIVE",
      }),
    ).toEqual(["RATIONALE_REQUIRED_FOR_OVERRIDE"]);
  });

  it("requires a rationale when asking for more evidence", () => {
    expect(
      validateDecision({
        decision: "NEEDS_MORE_EVIDENCE",
        rationale: "   ",
        overrideReason: null,
        aiVerdict: null,
      }),
    ).toEqual(["RATIONALE_REQUIRED_FOR_MORE_EVIDENCE"]);
  });

  it("rejects an override reason when nothing was overridden", () => {
    expect(
      validateDecision({
        decision: "CONFIRMED_TRUE_POSITIVE",
        rationale: "Reproduced by hand.",
        overrideReason: "The AI missed the payload.",
        aiVerdict: "TRUE_POSITIVE",
      }),
    ).toEqual(["OVERRIDE_REASON_WITHOUT_OVERRIDE"]);
  });

  it("returns every violation, not the first", () => {
    // A form that reveals one problem per submission wastes the time of someone
    // who still has the finding in their head.
    expect(
      validateDecision({
        decision: "NEEDS_MORE_EVIDENCE",
        rationale: null,
        overrideReason: "The AI was wrong.",
        aiVerdict: "TRUE_POSITIVE",
      }),
    ).toEqual([
      "RATIONALE_REQUIRED_FOR_MORE_EVIDENCE",
      "OVERRIDE_REASON_WITHOUT_OVERRIDE",
    ]);
  });

  it("accepts an agreeing decision with no rationale at all", () => {
    // The non-vacuity guard: without a case that returns [], every assertion
    // above would pass against a validator that rejected everything.
    expect(
      validateDecision({
        decision: "CONFIRMED_TRUE_POSITIVE",
        rationale: null,
        overrideReason: null,
        aiVerdict: "TRUE_POSITIVE",
      }),
    ).toEqual([]);
  });

  it("accepts an abstention-resolving decision with no rationale", () => {
    // The common case on the real corpus: the AI said INCONCLUSIVE on all 121
    // findings, so an analyst settling one is not overriding anything.
    expect(
      validateDecision({
        decision: "CONFIRMED_FALSE_POSITIVE",
        rationale: null,
        overrideReason: null,
        aiVerdict: "INCONCLUSIVE",
      }),
    ).toEqual([]);
  });
});
