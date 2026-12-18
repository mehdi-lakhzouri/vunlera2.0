"use client";

import * as React from "react";

import { ArrowLeft, ArrowRight, SlidersHorizontal } from "lucide-react";
import { toast } from "sonner";

import { scanProfilesApi } from "@/lib/api/endpoints";
import type { ScanConfigOverrides, ScanProfileConfig } from "@/lib/api/types";
import {
  buildScanOverrides,
  validatePassiveForm,
  type PassiveScanFormState,
} from "@/lib/scans/passive-config";
import type {
  PassiveScanMode,
  PassiveScanSpiderConfig,
} from "@/lib/scans/passive-scan-presets";
import { cn } from "@/lib/utils";
import {
  ScanConfigDialogContent,
  seedScanForm,
} from "@/components/scans/scan-config-dialog-content";
import {
  ConfigStep,
  PresetGrid,
  SAFETY_BADGES,
  ScanConfigStepper,
  WIZARD_STEPS,
} from "@/components/scans/scan-config-wizard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";

const ANALYSIS_ERROR_FIELDS = new Set([
  "maxAlertsPerRule",
  "maxBodySizeInBytes",
  "passiveScanMaxWaitMinutes",
]);

export interface ScanConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profileId: string | null;
  scanMode: PassiveScanMode;
  onScanModeChange: (mode: PassiveScanMode) => void;
  /** Committed when the user applies the Custom advanced config (or clears it). */
  onCustomOverridesChange: (overrides: ScanConfigOverrides | null) => void;
  /** Spider preset used to seed the custom form's discovery fields. */
  presetSpiderConfig: PassiveScanSpiderConfig;
}

/**
 * Coordinates the passive-scan wizard and owns its API boundary. Individual
 * configuration steps live in focused sibling files so this component remains
 * concerned only with navigation, loading, validation, and committing changes.
 */
export function ScanConfigDialog({
  open,
  onOpenChange,
  profileId,
  scanMode,
  onScanModeChange,
  onCustomOverridesChange,
  presetSpiderConfig,
}: ScanConfigDialogProps) {
  const [step, setStep] = React.useState<ConfigStep>("modes");
  const [draftMode, setDraftMode] = React.useState<PassiveScanMode>(scanMode);
  const [transitionDirection, setTransitionDirection] = React.useState<
    "forward" | "backward"
  >("forward");
  const [config, setConfig] = React.useState<ScanProfileConfig | null>(null);
  const [configError, setConfigError] = React.useState<string | null>(null);
  const [loadingConfig, setLoadingConfig] = React.useState(false);
  const [formState, setFormState] = React.useState<PassiveScanFormState | null>(
    null,
  );

  React.useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot re-seed on open
    setDraftMode(scanMode);
    setStep(scanMode === "custom" ? "discovery" : "modes");
    setTransitionDirection("forward");
  }, [open, scanMode]);

  React.useEffect(() => {
    if (!open || !profileId) return;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-open loading state
    setLoadingConfig(true);
    setConfigError(null);
    scanProfilesApi
      .config(profileId)
      .then(({ data }) => {
        if (cancelled) return;
        setConfig(data);
        setFormState(
          (current) => current ?? seedScanForm(data, presetSpiderConfig),
        );
      })
      .catch(() => {
        if (!cancelled) setConfigError("Could not load scan configuration.");
      })
      .finally(() => {
        if (!cancelled) setLoadingConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, profileId, presetSpiderConfig]);

  const currentStepIndex = WIZARD_STEPS.findIndex((item) => item.id === step);
  const currentStep = WIZARD_STEPS[currentStepIndex];
  const isCustomStep = step !== "modes";
  const errors =
    config && formState
      ? validatePassiveForm(
          formState,
          config.boundaries,
          config.ajaxBoundaries,
          config.clientBoundaries,
        )
      : {};
  const hasDiscoveryErrors = Object.keys(errors).some(
    (field) => !ANALYSIS_ERROR_FIELDS.has(field),
  );
  const hasAnalysisErrors = Object.keys(errors).some((field) =>
    ANALYSIS_ERROR_FIELDS.has(field),
  );
  const continueDisabled =
    !config ||
    !formState ||
    (step === "discovery" ? hasDiscoveryErrors : hasAnalysisErrors);

  function goToStep(nextStep: ConfigStep) {
    const nextIndex = WIZARD_STEPS.findIndex((item) => item.id === nextStep);
    setTransitionDirection(
      nextIndex > currentStepIndex ? "forward" : "backward",
    );
    setStep(nextStep);
  }

  function applyPreset() {
    onScanModeChange(draftMode);
    onCustomOverridesChange(null);
    onOpenChange(false);
  }

  function applyCustom() {
    if (!config || !formState) return;
    const validationErrors = validatePassiveForm(
      formState,
      config.boundaries,
      config.ajaxBoundaries,
      config.clientBoundaries,
    );
    if (Object.keys(validationErrors).length > 0) {
      toast.error("Fix the highlighted values before applying.");
      return;
    }

    onCustomOverridesChange(buildScanOverrides(formState));
    onScanModeChange("custom");
    onOpenChange(false);
    toast.success("Custom passive scan configuration applied.");
  }

  function resetToDefaults() {
    if (!config) return;
    setFormState(seedScanForm(config, presetSpiderConfig, true));
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="grid max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden p-0 sm:max-w-2xl lg:max-w-3xl">
        <DialogHeader className="space-y-4 border-b bg-muted/25 p-6 pr-12 text-left">
          <div className="flex items-start gap-4">
            {isCustomStep ? (
              <Button
                variant="outline"
                size="icon"
                className="size-10 shrink-0"
                onClick={() =>
                  goToStep(WIZARD_STEPS[currentStepIndex - 1]?.id ?? "modes")
                }
                aria-label="Back to previous step"
              >
                <ArrowLeft className="size-4" />
              </Button>
            ) : (
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl border bg-background text-primary ring-1 ring-border">
                <SlidersHorizontal className="size-5" />
              </span>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <DialogTitle className="text-xl">
                  {currentStep.title}
                </DialogTitle>
                <Badge variant="outline" className="text-[11px]">
                  Step {currentStepIndex + 1} of {WIZARD_STEPS.length}
                </Badge>
              </div>
              <DialogDescription>{currentStep.description}</DialogDescription>
            </div>
          </div>
          <ScanConfigStepper
            currentStepIndex={currentStepIndex}
            onStepChange={goToStep}
          />
          <div className="flex flex-wrap gap-1.5">
            {SAFETY_BADGES.map((badge) => (
              <Badge
                key={badge}
                variant="outline"
                className="rounded-lg bg-background/60 text-[11px]"
              >
                {badge}
              </Badge>
            ))}
          </div>
        </DialogHeader>

        <ScrollArea className="min-h-0 overflow-hidden">
          <div
            key={step}
            className={cn(
              "space-y-4 p-6 pb-8 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-300",
              transitionDirection === "forward"
                ? "motion-safe:slide-in-from-right-2"
                : "motion-safe:slide-in-from-left-2",
            )}
          >
            {step === "modes" ? (
              <PresetGrid
                draftMode={draftMode}
                onSelect={(value) => setDraftMode(value as PassiveScanMode)}
              />
            ) : (
              <ScanConfigDialogContent
                step={step}
                config={config}
                formState={formState}
                setFormState={setFormState}
                errors={errors}
                loading={loadingConfig}
                error={configError}
                open={open}
              />
            )}
          </div>
        </ScrollArea>

        <DialogFooter className="relative z-10 shrink-0 border-t bg-background p-4">
          {step === "review" ? (
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Button
                variant="ghost"
                size="sm"
                disabled={!config}
                onClick={resetToDefaults}
              >
                Reset to defaults
              </Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => goToStep("analysis")}
                >
                  <ArrowLeft className="size-4" />
                  Back to analysis
                </Button>
                <Button
                  size="sm"
                  onClick={applyCustom}
                  disabled={
                    !config || !formState || Object.keys(errors).length > 0
                  }
                >
                  Apply custom config
                </Button>
              </div>
            </div>
          ) : isCustomStep ? (
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Button
                variant="ghost"
                size="sm"
                disabled={!config}
                onClick={resetToDefaults}
              >
                Reset to defaults
              </Button>
              <div className="flex flex-col-reverse gap-2 sm:flex-row">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    goToStep(step === "discovery" ? "modes" : "discovery")
                  }
                >
                  <ArrowLeft className="size-4" />
                  Back
                </Button>
                <Button
                  size="sm"
                  disabled={continueDisabled}
                  onClick={() =>
                    goToStep(step === "discovery" ? "analysis" : "review")
                  }
                >
                  Continue
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
              >
                Cancel
              </Button>
              {draftMode === "custom" ? (
                <Button size="sm" onClick={() => goToStep("discovery")}>
                  Build custom scan
                  <ArrowRight className="size-4" />
                </Button>
              ) : (
                <Button size="sm" onClick={applyPreset}>
                  Apply
                </Button>
              )}
            </div>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
