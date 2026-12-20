// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AiAgentVerdict, AiVerdictStep } from "@/lib/scanning/types";
import { ReasoningTrace, TraceContaminationNotice } from "./reasoning-trace";

afterEach(cleanup);

function step(overrides: Partial<AiVerdictStep> = {}): AiVerdictStep {
  return {
    stepIndex: 0,
    actionKind: "CALL_TOOL",
    tool: "plugin_behavior",
    reasoning: "Checking what the rule claims.",
    observationOk: true,
    observationSummary: "Rule 10038 makes a DETERMINISTIC_ASSERTION claim.",
    observationErrorCode: null,
    latencyMs: 12,
    cited: false,
    ...overrides,
  };
}

function verdict(overrides: Partial<AiAgentVerdict> = {}): AiAgentVerdict {
  return {
    publicId: "aivd_abc",
    verdict: "INCONCLUSIVE",
    confidence: "LOW",
    rationale: "The evidence could not settle the question.",
    supportingStepIndexes: [],
    contradictingStepIndexes: [],
    detectionVerdict: null,
    securityAssessment: null,
    criticAccepted: false,
    criticModelCalled: false,
    criticIssues: [],
    guardVetoed: false,
    provenance: "AI_AGENT",
    evidence: {
      status: null,
      recipeVersion: null,
      integrityVerified: false,
      decision: null,
      reasonCodes: [],
    },
    explanationStatus: "NOT_REQUIRED",
    reuse: {
      isReused: false,
      sourceCriticAccepted: null,
      reuseValidated: null,
      derivedFromFindingPublicId: null,
      derivedFromVerdictPublicId: null,
    },
    run: {
      publicId: "airn_abc",
      state: "ABSTAINED",
      stopReason: "MODEL_ABSTAINED",
      stepCount: 1,
      modelRevision: "qwen3:8b",
      promptVersion: "agent-step-v1",
      registryVersion: null,
      guardPolicyVersion: "guard-v1",
      criticPolicyVersion: "critic-v1",
      startedAt: null,
      completedAt: null,
    },
    trace: [step()],
    createdAt: "2026-07-24T10:00:00.000Z",
    ...overrides,
  };
}

describe("a stop reason an analyst can act on", () => {
  it("translates the enum into what actually happened", () => {
    // "CRITIC_FORCED_ABSTENTION" tells a reviewer nothing. "A reviewing pass
    // rejected the draft" tells them the conclusion was contested rather than
    // never attempted, which changes what they do next.
    render(
      <ReasoningTrace
        verdict={verdict({
          run: {
            ...verdict().run!,
            stopReason: "CRITIC_FORCED_ABSTENTION",
          },
        })}
      />,
    );

    expect(
      screen.getByText(/rejected the draft conclusion/i),
    ).toBeInTheDocument();
  });

  it("says plainly when a verdict cited no evidence at all", () => {
    render(<ReasoningTrace verdict={verdict()} />);

    expect(screen.getByText(/None — it cited no evidence/)).toBeInTheDocument();
  });
});

describe("a borrowed verdict is not an empty investigation", () => {
  it("does not crash when a legacy reused verdict omits reuse metadata", () => {
    render(
      <ReasoningTrace
        verdict={verdict({
          provenance: "REUSED",
          trace: [],
          reuse: undefined,
        })}
      />,
    );

    expect(
      screen.getByText(/reasoned for a different finding/i),
    ).toBeInTheDocument();
  });

  it("explains that the reasoning belongs to another finding", () => {
    // A reused verdict has stepCount 0 and no trace. An empty step list would
    // read as "it investigated nothing", when in fact it investigated a
    // different finding — 107 of the 121 in the real corpus are like this.
    render(
      <ReasoningTrace
        verdict={verdict({
          trace: [],
          reuse: {
            isReused: true,
            sourceCriticAccepted: true,
            reuseValidated: true,
            derivedFromFindingPublicId: "fnd_source",
            derivedFromVerdictPublicId: "aivd_source",
          },
        })}
      />,
    );

    expect(
      screen.getByText(/reasoned for a different finding/i),
    ).toBeInTheDocument();
    expect(screen.getByText("fnd_source")).toBeInTheDocument();
  });

  it("refuses to let sharing look like corroboration", () => {
    render(
      <ReasoningTrace
        verdict={verdict({
          trace: [],
          reuse: {
            isReused: true,
            sourceCriticAccepted: true,
            reuseValidated: true,
            derivedFromFindingPublicId: "fnd_source",
            derivedFromVerdictPublicId: "aivd_source",
          },
        })}
      />,
    );

    expect(
      screen.getByText(/one investigation, not ten agreeing ones/i),
    ).toBeInTheDocument();
  });
});

describe("what the guard overruled", () => {
  it("stays silent when nothing was vetoed", () => {
    const { container } = render(
      <TraceContaminationNotice verdict={verdict()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("explains a veto as code overruling the model", () => {
    render(
      <TraceContaminationNotice verdict={verdict({ guardVetoed: true })} />,
    );

    expect(
      screen.getByText(/cannot be talked out of its decision/i),
    ).toBeInTheDocument();
  });
});
