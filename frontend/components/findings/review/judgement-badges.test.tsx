// @vitest-environment jsdom

import {
  cleanup,
  render as rtlRender,
  screen,
} from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AiAgentVerdictValue, FindingAiAnalysis } from "@/lib/scanning/types";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  AiVerdictBadge,
  AnalystDecisionBadge,
  DetectionImpactAxes,
  ReviewPriorityMeter,
} from "./judgement-badges";

afterEach(cleanup);

/**
 * The dashboard layout wraps every page in a TooltipProvider, so these badges
 * get one in the app. Tests render outside that layout and have to supply it —
 * without this the failure is Radix's "must be used within TooltipProvider",
 * which says nothing about the component under test.
 */
function render(ui: React.ReactElement) {
  return rtlRender(<TooltipProvider>{ui}</TooltipProvider>);
}

/**
 * Doc 16 §8 forbids the three judgements sharing a badge, a column or a colour
 * scale. These tests assert the SHAPE language that enforces it, because colour
 * alone fails in greyscale, fails for colour-vision deficiency, and fails the
 * moment a screenshot lands in a report.
 */

function analysis(overrides: Partial<FindingAiAnalysis> = {}) {
  return {
    revision: 1,
    state: "AVAILABLE",
    score: 62,
    rawScore: 55,
    sourceFloor: 40,
    tier: "MEDIUM",
    evidenceGrade: "C",
    limitations: [],
    analysedAt: "2026-07-24T10:00:00.000Z",
    tpFpDetermined: false,
    ...overrides,
  } as FindingAiAnalysis;
}

describe("the three judgements do not look alike", () => {
  it("draws the AI verdict as a dashed outline, never a filled badge", () => {
    // Dashed reads as "not final" without a word of explanation, and it is the
    // cheapest way to stop advice being mistaken for a decision.
    const { container } = render(
      <AiVerdictBadge verdict="INCONCLUSIVE" confidence="LOW" />,
    );
    const badge = container.querySelector("span");

    expect(badge?.className).toContain("border-dashed");
    expect(badge?.className).not.toContain("bg-teal");
  });

  it("draws the analyst decision as a solid fill, never an outline", () => {
    const { container } = render(
      <AnalystDecisionBadge decision="CONFIRMED_FALSE_POSITIVE" />,
    );
    const badge = container.querySelector("span");

    expect(badge?.className).toContain("bg-teal-600");
    expect(badge?.className).not.toContain("border-dashed");
  });

  it("draws review priority as a meter rather than a badge", () => {
    // A bar reads as "how much"; a pill reads as "what kind". Priority is a
    // quantity and makes no truth claim, so it gets the quantity form.
    render(<ReviewPriorityMeter ai={analysis()} />);

    expect(screen.getByRole("progressbar")).toBeInTheDocument();
  });

  it("keeps the AI verdict out of every colour family in use", () => {
    // Scanner risk is red/orange/yellow/blue, finding status green, AI priority
    // violet, analyst teal. Tinting the verdict too would build a fifth scale
    // beside four others and invite reading TRUE_POSITIVE as a severity.
    const { container } = render(
      <AiVerdictBadge verdict="TRUE_POSITIVE" confidence="HIGH" />,
    );
    const className = container.querySelector("span")?.className ?? "";

    for (const family of ["red-", "orange-", "yellow-", "green-", "violet-", "teal-"]) {
      expect(className).not.toContain(family);
    }
  });
});

describe("what each judgement says about itself", () => {
  it("names the AI as the source and states its confidence, unhedged", () => {
    // Literal and uppercase-worthy, never a probability word like "likely" —
    // a verdict here was DEMONSTRATED by a deterministic recipe, not guessed.
    render(<AiVerdictBadge verdict="FALSE_POSITIVE" confidence="MEDIUM" />);

    expect(screen.getByText(/AI: FALSE POSITIVE/)).toBeInTheDocument();
    expect(screen.getByText(/medium confidence/)).toBeInTheDocument();
  });

  it("calls an abstention a processing status rather than a blank", () => {
    // 121 of 121 verdicts on the only corpus ever measured were INCONCLUSIVE.
    // "no verdict" would read as "nothing to worry about" on every finding in
    // the product.
    render(<AiVerdictBadge verdict="INCONCLUSIVE" confidence="LOW" />);

    expect(screen.getByText(/Needs more evidence/)).toBeInTheDocument();
  });

  it("marks a shared verdict as shared", () => {
    // A reused verdict was never reviewed for THIS finding (G6 §3), and a
    // reviewer must see that rather than infer it.
    render(
      <AiVerdictBadge verdict="INCONCLUSIVE" confidence="LOW" reused />,
    );

    expect(screen.getByText(/shared/)).toBeInTheDocument();
  });

  it("renders an unexpected backend verdict instead of crashing", () => {
    render(
      <AiVerdictBadge
        verdict={"NEEDS_REVIEW" as AiAgentVerdictValue}
        confidence="LOW"
      />,
    );

    expect(screen.getByText("AI: NEEDS REVIEW")).toBeInTheDocument();
  });

  it("renders a superseded analyst decision as struck through", () => {
    const { container } = render(
      <AnalystDecisionBadge decision="INCONCLUSIVE" superseded />,
    );

    expect(container.querySelector("span")?.className).toContain(
      "line-through",
    );
  });

  it("renders an unexpected analyst decision instead of crashing", () => {
    render(
      <AnalystDecisionBadge
        decision={"ESCALATED_TO_OWNER" as never}
        analystName="Ari"
      />,
    );

    expect(screen.getByText("ESCALATED TO OWNER")).toBeInTheDocument();
  });
});

describe("detection is not impact", () => {
  it("renders nothing for a v1 verdict that never split the two axes", () => {
    // Half of a two-axis story is more misleading than none of it: showing a
    // detection with no impact beside it invites reading detection AS impact,
    // the exact conflation the refonte exists to end.
    const { container } = render(
      <DetectionImpactAxes detection={null} assessment={null} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when only one axis is present", () => {
    const { container } = render(
      <DetectionImpactAxes detection="CONFIRMED" assessment={null} />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it("states a confirmed-but-unsettled finding as two separate claims", () => {
    // A confirmed detection whose impact needs context is NOT a true positive.
    // The reader must see the detection is real AND that its impact is open,
    // as two facts, not one blurred one.
    render(
      <DetectionImpactAxes detection="CONFIRMED" assessment="NEEDS_CONTEXT" />,
    );

    expect(screen.getByText("Detection is not impact")).toBeInTheDocument();
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByText("Impact needs context")).toBeInTheDocument();
  });

  it("renders unexpected backend axis values instead of crashing", () => {
    render(
      <DetectionImpactAxes
        detection={"TRUE_POSITIVE_SUPPORTED" as never}
        assessment={"REQUIRES_REVIEW" as never}
      />,
    );

    expect(screen.getByText("TRUE POSITIVE SUPPORTED")).toBeInTheDocument();
    expect(screen.getByText("REQUIRES REVIEW")).toBeInTheDocument();
  });

  it("names a confirmed-but-inert detection as having no security impact", () => {
    render(
      <DetectionImpactAxes
        detection="CONFIRMED"
        assessment="NOT_SECURITY_RELEVANT"
      />,
    );

    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByText("No security impact")).toBeInTheDocument();
  });
});

describe("the priority meter says what it is not", () => {
  it("states in its own text that it is not a truth claim", () => {
    render(<ReviewPriorityMeter ai={analysis()} />);

    expect(
      screen.getByText(/not an assessment of whether this finding is real/i),
    ).toBeInTheDocument();
  });

  it("carries the same caveat in its accessible name", () => {
    // A screen reader user hears the number; they must hear the caveat too,
    // not just see it in small print beside the bar.
    render(<ReviewPriorityMeter ai={analysis()} />);

    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-label",
      expect.stringContaining("not an assessment of whether the finding is real"),
    );
  });

  it("reports unavailability rather than drawing an empty bar at zero", () => {
    // A 0-width meter reads as "lowest priority", which is a claim. Absence is
    // not a score of zero.
    render(<ReviewPriorityMeter ai={analysis({ state: "PENDING" })} />);

    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.getByText(/unavailable/i)).toBeInTheDocument();
  });
});
