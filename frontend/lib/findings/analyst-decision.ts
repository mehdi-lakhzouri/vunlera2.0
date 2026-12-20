import type {
  AiAgentVerdictValue,
  AnalystDecisionValue,
} from "@/lib/scanning/types";

/**
 * The client-side mirror of the backend's decision rules.
 *
 * ## Why this exists twice
 *
 * The backend is authoritative and rejects a malformed decision on its own —
 * `analyst-decision.domain.ts` is where the rule really lives, and this file
 * can be deleted without weakening a single guarantee. It exists so an analyst
 * finds out that a rationale is required BEFORE they submit, rather than by
 * having a form they have already filled in bounce back at them.
 *
 * That makes it a duplication with a real cost: if the two drift, the UI either
 * blocks something the server would accept, or lets through something the
 * server will refuse. The mitigation is that the server always re-checks and
 * its answer wins — the form renders backend violations verbatim when they
 * arrive, so a drift shows up as a visible disagreement rather than as silent
 * client-side truth.
 */

/**
 * Whether the analyst's conclusion contradicts the AI's.
 *
 * NULL, not false, when there is nothing to disagree with. "The analyst
 * disagreed" and "the AI never said anything" are different facts, and only one
 * of them means an override. An `INCONCLUSIVE` verdict asserts nothing, so
 * nothing can contradict it.
 */
export function agreementWith(
  decision: AnalystDecisionValue,
  aiVerdict: AiAgentVerdictValue | null,
): boolean | null {
  if (aiVerdict === null || aiVerdict === "INCONCLUSIVE") return null;

  if (aiVerdict === "TRUE_POSITIVE") {
    if (decision === "CONFIRMED_TRUE_POSITIVE") return true;
    if (decision === "CONFIRMED_FALSE_POSITIVE") return false;
    return null;
  }

  if (decision === "CONFIRMED_FALSE_POSITIVE") return true;
  if (decision === "CONFIRMED_TRUE_POSITIVE") return false;
  return null;
}

/** True when the analyst directly contradicted a directional AI verdict. */
export function isOverride(
  decision: AnalystDecisionValue,
  aiVerdict: AiAgentVerdictValue | null,
): boolean {
  return agreementWith(decision, aiVerdict) === false;
}

export type DecisionViolation =
  | "RATIONALE_REQUIRED_FOR_OVERRIDE"
  | "RATIONALE_REQUIRED_FOR_MORE_EVIDENCE"
  | "OVERRIDE_REASON_WITHOUT_OVERRIDE";

export const VIOLATION_MESSAGE: Record<DecisionViolation, string> = {
  RATIONALE_REQUIRED_FOR_OVERRIDE:
    "A rationale is required when your decision contradicts the AI verdict.",
  RATIONALE_REQUIRED_FOR_MORE_EVIDENCE:
    "A rationale is required when requesting more evidence, so the next reader knows what to look for.",
  OVERRIDE_REASON_WITHOUT_OVERRIDE:
    "An override reason is only meaningful when the decision contradicts the AI verdict.",
};

/**
 * Every violation, not the first.
 *
 * A form that reveals one problem per submission wastes an analyst's time, and
 * this one is filled in while they still have the finding in their head.
 */
export function validateDecision(input: {
  decision: AnalystDecisionValue;
  rationale: string | null;
  overrideReason: string | null;
  aiVerdict: AiAgentVerdictValue | null;
}): DecisionViolation[] {
  const violations: DecisionViolation[] = [];
  const rationale = input.rationale?.trim() ?? "";
  const overrideReason = input.overrideReason?.trim() ?? "";
  const override = isOverride(input.decision, input.aiVerdict);

  if (override && rationale.length === 0) {
    violations.push("RATIONALE_REQUIRED_FOR_OVERRIDE");
  }
  if (input.decision === "NEEDS_MORE_EVIDENCE" && rationale.length === 0) {
    violations.push("RATIONALE_REQUIRED_FOR_MORE_EVIDENCE");
  }
  if (!override && overrideReason.length > 0) {
    violations.push("OVERRIDE_REASON_WITHOUT_OVERRIDE");
  }

  return violations;
}
