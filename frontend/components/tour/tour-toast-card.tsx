"use client";

import { InfoIcon, XIcon } from "lucide-react";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { TourStep } from "@/lib/tour/steps";

interface TourToastCardProps {
  step: TourStep;
  stepIndex: number;
  totalSteps: number;
  isOffPath: boolean;
  canGoBack: boolean;
  isLastStep: boolean;
  onBack: () => void;
  onNext: () => void;
  onFinish: () => void;
  onSkip: () => void;
}

/**
 * The tour's step navigator, rendered via `toast.custom(...)` in
 * lib/tour/tour-context.tsx. One instance is kept alive and updated in place
 * for the whole tour, so this component owns no state of its own.
 */
export function TourToastCard({
  step,
  stepIndex,
  totalSteps,
  isOffPath,
  canGoBack,
  isLastStep,
  onBack,
  onNext,
  onFinish,
  onSkip,
}: TourToastCardProps) {
  const Icon = step.icon;

  return (
    // `key` is what makes the entrance replay. Sonner updates this toast in
    // place as the step changes, so without a changing key React would patch
    // the existing nodes and the animation — which only runs on mount — would
    // play once for the whole tour.
    <div
      key={step.id}
      className="w-[min(360px,calc(100vw-2rem))] animate-in fade-in-0 zoom-in-95 duration-300 ease-out"
    >
      <Card size="sm" className="shadow-lg ring-1 ring-border">
        <CardHeader>
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Step {stepIndex + 1} of {totalSteps}
              </p>
              <CardTitle className="mt-0.5">{step.title}</CardTitle>
            </div>
          </div>
          <CardAction>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Skip tour"
              onClick={onSkip}
              className="text-muted-foreground"
            >
              <XIcon className="size-3.5" />
            </Button>
          </CardAction>
        </CardHeader>

        <CardContent>
          <CardDescription>{step.description}</CardDescription>
          {isOffPath ? (
            <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
              <InfoIcon className="size-3 shrink-0" aria-hidden="true" />
              Viewing a different page — Next/Back will bring you back on
              track.
            </p>
          ) : null}
          <Progress
            value={((stepIndex + 1) / totalSteps) * 100}
            className="mt-3 h-1.5"
          />
        </CardContent>

        <CardFooter className="justify-between">
          <Button variant="ghost" size="sm" onClick={onSkip}>
            Skip
          </Button>
          <div className="flex gap-1.5">
            {canGoBack ? (
              <Button variant="outline" size="sm" onClick={onBack}>
                Back
              </Button>
            ) : null}
            <Button size="sm" onClick={isLastStep ? onFinish : onNext}>
              {isLastStep ? "Finish" : "Next"}
            </Button>
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}
