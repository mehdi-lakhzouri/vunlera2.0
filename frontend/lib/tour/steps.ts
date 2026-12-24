import { PartyPopper, type LucideIcon } from "lucide-react";

import { MENU_GROUPS, visibleItems } from "@/lib/navigation";

/**
 * Where the step navigator sits on screen.
 *
 * Deliberately only right and centre anchors: the app sidebar owns the left
 * edge (and its footer holds the account menu), so a `*-left` card would sit on
 * top of navigation the tour is actively telling the user to look at.
 */
export type TourPosition =
  | "bottom-right"
  | "top-right"
  | "bottom-center"
  | "top-center";

/**
 * The rotation applied when a step does not name its own position.
 *
 * Moving the card between steps is the point: a navigator pinned to one corner
 * hides that corner for the whole tour, and the eye stops registering an
 * element that never moves. Four anchors mean consecutive steps always differ
 * while the card still returns to familiar places.
 */
const POSITION_CYCLE: TourPosition[] = [
  "bottom-right",
  "top-right",
  "bottom-center",
  "top-center",
];

export interface TourStep {
  id: string;
  title: string;
  /** One short, concrete line — no filler. */
  description: string;
  /** The route this step is about. `null` only for the closing step. */
  path: string | null;
  icon: LucideIcon;
  /** Overrides the rotation for steps whose page needs a specific corner kept clear. */
  position?: TourPosition;
}

const FINISH: TourStep = {
  id: "finish",
  title: "You're all set",
  description: "Replay this anytime from the compass icon in the top bar.",
  path: null,
  icon: PartyPopper,
  // Pinned beside the control it names, so the eye lands on the compass icon
  // while the sentence is still on screen.
  position: "top-right",
};

/** The guided tour follows the navigation, limited to what the user can open. */
export function resolveTourSteps(
  can: Parameters<typeof visibleItems>[1],
): TourStep[] {
  const pages = MENU_GROUPS.flatMap(({ items }) => items);
  const steps = visibleItems(pages, can).flatMap(
    ({ href, label, icon, tour }) =>
      tour
        ? [{ id: href, title: label, description: tour, path: href, icon }]
        : [],
  );
  return [...steps, FINISH];
}

/**
 * Where a given step's card should sit.
 *
 * Keyed off the step's index in the resolved list, so that the card moves on every
 * step whatever the role.
 */
export function tourPositionFor(step: TourStep, index: number): TourPosition {
  return step.position ?? POSITION_CYCLE[index % POSITION_CYCLE.length];
}
