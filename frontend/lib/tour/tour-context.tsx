"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth/auth-context";
import { DASHBOARD_PATH } from "@/lib/auth/onboarding";
import { readTourStatus, writeTourStatus } from "@/lib/tour/tour-storage";
import { resolveTourSteps, tourPositionFor, type TourStep } from "@/lib/tour/steps";
import { TourToastCard } from "@/components/tour/tour-toast-card";

type TourPhase = "idle" | "active" | "skipped" | "completed";

interface TourContextValue {
  phase: TourPhase;
  currentStep: TourStep | null;
  stepIndex: number;
  totalSteps: number;
  isOffPath: boolean;
  /** Always (re)starts the tour from step 1, regardless of stored status. */
  start: () => void;
  next: () => void;
  back: () => void;
  skip: () => void;
  finish: () => void;
}

const TourContext = React.createContext<TourContextValue | null>(null);

/** The one toast instance every step updates in place. */
const TOUR_TOAST_ID = "product-tour";

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const [phase, setPhase] = React.useState<TourPhase>("idle");
  const [rawStepIndex, setStepIndex] = React.useState(0);

  const steps = React.useMemo(
    () => resolveTourSteps(user?.role === "ADMIN"),
    [user?.role],
  );

  // Derived, not stored: if the available steps ever shrink mid-tour (a role
  // change), this clamps for free instead of needing an effect to correct
  // out-of-range state.
  const stepIndex = Math.min(rawStepIndex, steps.length - 1);

  const currentStep = phase === "active" ? (steps[stepIndex] ?? null) : null;
  const isOffPath = Boolean(
    currentStep?.path && currentStep.path !== pathname,
  );

  const start = React.useCallback(() => {
    setStepIndex(0);
    setPhase("active");
  }, []);

  const next = React.useCallback(() => {
    setStepIndex((prev) => Math.min(prev + 1, steps.length - 1));
  }, [steps.length]);

  const back = React.useCallback(() => {
    setStepIndex((prev) => Math.max(prev - 1, 0));
  }, []);

  const skip = React.useCallback(() => {
    setPhase("skipped");
    if (user) writeTourStatus(user.id, "skipped");
  }, [user]);

  const finish = React.useCallback(() => {
    setPhase("completed");
    if (user) writeTourStatus(user.id, "completed");
  }, [user]);

  // Drive navigation only when the tour itself advances the step (start /
  // next / back) — never in response to the user navigating on their own,
  // which is what lets a manual sidebar click coexist with the tour instead
  // of being fought by it (see isOffPath above).
  React.useEffect(() => {
    if (phase !== "active") return;
    const step = steps[stepIndex];
    if (step?.path && step.path !== pathname) router.push(step.path);
    // pathname is intentionally excluded: this effect must fire only on
    // stepIndex/phase changes, not on every external navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, stepIndex, steps, router]);

  // Auto-offer once per eligible user, the first time they land on the
  // dashboard, unless this browser already recorded a skipped/completed tour
  // for them.
  const hasAutoOfferedRef = React.useRef(false);
  React.useEffect(() => {
    if (!user) return;
    if (user.role !== "ADMIN" && user.role !== "PENTESTER") return;
    if (pathname !== DASHBOARD_PATH) return;
    if (hasAutoOfferedRef.current) return;
    if (readTourStatus(user.id)) return;
    hasAutoOfferedRef.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    start();
  }, [user, pathname, start]);

  // The toast lifecycle: one persistent, position-pinned card, updated in
  // place as the step changes, dismissed the moment the tour leaves "active".
  //
  // hasShownToastRef guards every dismiss() call: sonner's dismiss notification
  // is delivered to the Toaster asynchronously via requestAnimationFrame, while
  // toast CREATION is delivered via a separate setTimeout — so a dismiss() call
  // issued for an id that does not exist yet can still be QUEUED when a create()
  // for that same id runs moments later, and then land afterwards, deleting the
  // toast the instant it appears. Calling dismiss() only for an id we know we
  // actually created removes the race instead of trying to win it.
  const isProgrammaticDismissRef = React.useRef(false);
  const hasShownToastRef = React.useRef(false);
  React.useEffect(() => {
    if (phase !== "active") {
      if (hasShownToastRef.current) {
        hasShownToastRef.current = false;
        isProgrammaticDismissRef.current = true;
        toast.dismiss(TOUR_TOAST_ID);
      }
      return;
    }
    const step = steps[stepIndex];
    if (!step) return;
    const isLastStep = stepIndex === steps.length - 1;
    hasShownToastRef.current = true;
    toast.custom(
      () => (
        <TourToastCard
          step={step}
          stepIndex={stepIndex}
          totalSteps={steps.length}
          isOffPath={Boolean(step.path && step.path !== pathname)}
          canGoBack={stepIndex > 0}
          isLastStep={isLastStep}
          onBack={back}
          onNext={next}
          onFinish={finish}
          onSkip={skip}
        />
      ),
      {
        id: TOUR_TOAST_ID,
        duration: Infinity,
        // Moves per step. Sonner renders one list per occupied position and
        // re-parents a toast whose position changes, which is what produces the
        // card travelling across the screen rather than redrawing in place.
        position: tourPositionFor(step, stepIndex),
        unstyled: true,
        onDismiss: () => {
          if (isProgrammaticDismissRef.current) {
            isProgrammaticDismissRef.current = false;
            return;
          }
          // A manual swipe/close is treated the same as pressing Skip.
          skip();
        },
      },
    );
  }, [phase, stepIndex, steps, pathname, back, next, finish, skip]);

  // Unmount safety net (e.g. the user logs out mid-tour, which unmounts this
  // provider entirely via RequireAuth). Same guard as above — only dismiss a
  // toast we know we actually created.
  React.useEffect(() => {
    return () => {
      if (hasShownToastRef.current) {
        isProgrammaticDismissRef.current = true;
        toast.dismiss(TOUR_TOAST_ID);
      }
    };
  }, []);

  const value = React.useMemo<TourContextValue>(
    () => ({
      phase,
      currentStep,
      stepIndex,
      totalSteps: steps.length,
      isOffPath,
      start,
      next,
      back,
      skip,
      finish,
    }),
    [phase, currentStep, stepIndex, steps.length, isOffPath, start, next, back, skip, finish],
  );

  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}

export function useTour(): TourContextValue {
  const ctx = React.useContext(TourContext);
  if (!ctx) throw new Error("useTour must be used within <TourProvider>");
  return ctx;
}
