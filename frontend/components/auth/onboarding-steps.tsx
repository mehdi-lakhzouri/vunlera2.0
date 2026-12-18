"use client";

import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

const STEPS = [
  { key: "password", label: "Set password" },
  { key: "profile", label: "Complete profile" },
] as const;

type StepKey = (typeof STEPS)[number]["key"];

/**
 * Compact overview of the two-step onboarding journey (temporary password ->
 * profile completion). Each step page renders its own single-phase form; this
 * only orients the user on where they are in the larger flow.
 */
export function OnboardingSteps({ current }: { current: StepKey }) {
  const currentIndex = STEPS.findIndex((step) => step.key === current);

  return (
    <ol
      aria-label="Onboarding progress"
      className="animate-fade-in-up flex items-center gap-3"
    >
      {STEPS.map((step, index) => {
        const isDone = index < currentIndex;
        const isCurrent = index === currentIndex;
        return (
          <li key={step.key} className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "flex size-7 items-center justify-center rounded-full border text-xs font-semibold transition-colors duration-300",
                  isDone && "border-primary bg-primary text-primary-foreground",
                  isCurrent && "border-primary text-primary",
                  !isDone && !isCurrent && "border-border text-muted-foreground",
                )}
              >
                {isDone ? <Check className="size-3.5" /> : index + 1}
              </span>
              <span
                aria-current={isCurrent ? "step" : undefined}
                className={cn(
                  "text-sm font-medium transition-colors duration-300",
                  isCurrent ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {step.label}
              </span>
            </div>
            {index < STEPS.length - 1 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "h-px w-8 transition-colors duration-300 sm:w-12",
                  isDone ? "bg-primary" : "bg-border",
                )}
              />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
