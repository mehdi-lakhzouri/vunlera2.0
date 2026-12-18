// @vitest-environment jsdom

import {
  cleanup,
  render as rtlRender,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AiAgentVerdict } from "@/lib/api/types";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AutomatedVerdictPanel } from "./automated-verdict-panel";

afterEach(cleanup);

function render(ui: React.ReactElement) {
  return rtlRender(<TooltipProvider>{ui}</TooltipProvider>);
}

function verdict(overrides: Partial<AiAgentVerdict> = {}): AiAgentVerdict {
  return {
    publicId: "aivd_legacy",
    verdict: "TRUE_POSITIVE",
    confidence: "HIGH",
    rationale: "The recipe demonstrated the finding.",
    supportingStepIndexes: [],
    contradictingStepIndexes: [],
    detectionVerdict: null,
    securityAssessment: null,
    criticAccepted: null,
    criticModelCalled: null,
    criticIssues: [],
    guardVetoed: false,
    provenance: "DETERMINISTIC_HTTP_RECIPE",
    evidence: {
      status: "COMPLETE",
      recipeVersion: "recipe-v1",
      integrityVerified: true,
      decision: "TRUE_POSITIVE_SUPPORTED",
      reasonCodes: [],
    },
    explanationStatus: "AVAILABLE",
    reuse: null,
    run: {
      publicId: "airn_legacy",
      state: "COMPLETED",
      stopReason: "CRITIC_ACCEPTED",
      stepCount: 1,
      modelRevision: "qwen3:8b",
      promptVersion: "agent-step-v1",
      registryVersion: null,
      guardPolicyVersion: null,
      criticPolicyVersion: null,
      startedAt: null,
      completedAt: null,
    },
    trace: [],
    createdAt: "2026-07-24T10:00:00.000Z",
    ...overrides,
  };
}

describe("legacy verdict payloads", () => {
  it("renders when run, trace and evidence metadata are missing", () => {
    render(
      <AutomatedVerdictPanel
        verdict={verdict({
          evidence: undefined,
          run: undefined,
          trace: undefined,
        })}
        loading={false}
        hasPlan={false}
        onOpenPlan={vi.fn()}
      />,
    );

    expect(screen.getByText(/Run metadata not recorded/i)).toBeInTheDocument();
    expect(
      screen.getByText(/evidence metadata not recorded/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/No steps were recorded for this run/i),
    ).toBeInTheDocument();
  });
});
