import type { AiAgentVerdict, AiVerdictStep } from "@/lib/scanning/types";

type VerdictWithOptionalReuse = Pick<AiAgentVerdict, "provenance"> & {
  reuse?: AiAgentVerdict["reuse"] | null;
};

/**
 * Older verdict payloads can omit `reuse`. A reused verdict is still recorded
 * in `provenance`, so prefer the explicit flag when present and fall back to
 * provenance for legacy rows.
 */
export function isAiVerdictReused(verdict: VerdictWithOptionalReuse): boolean {
  return verdict.reuse?.isReused ?? verdict.provenance === "REUSED";
}

export function getAiVerdictReuse(
  verdict: VerdictWithOptionalReuse,
): AiAgentVerdict["reuse"] | null {
  return verdict.reuse ?? null;
}

export function getAiVerdictRun(verdict: {
  run?: AiAgentVerdict["run"] | null;
}): NonNullable<AiAgentVerdict["run"]> | null {
  return verdict.run ?? null;
}

export function getAiVerdictTrace(verdict: {
  trace?: AiVerdictStep[] | null;
}): AiVerdictStep[] {
  return verdict.trace ?? [];
}

export function getAiVerdictEvidence(verdict: {
  evidence?: AiAgentVerdict["evidence"] | null;
}): NonNullable<AiAgentVerdict["evidence"]> | null {
  return verdict.evidence ?? null;
}
