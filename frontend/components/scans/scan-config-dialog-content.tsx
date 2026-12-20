"use client";

import * as React from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Spinner } from "@/components/ui/spinner";
import type { ScanProfileConfig } from "@/lib/scanning/types";
import {
  formStateFromDefaults,
  type PassiveScanFormState,
} from "@/lib/scans/passive-config";
import type { PassiveScanSpiderConfig } from "@/lib/scans/passive-scan-presets";
import { AnalysisConfigStep } from "@/components/scans/scan-config-analysis-step";
import { DiscoveryConfigStep } from "@/components/scans/scan-config-discovery-step";
import { ReviewConfigStep } from "@/components/scans/scan-config-review-step";
import type { ConfigStep } from "@/components/scans/scan-config-wizard";

export function seedScanForm(
  config: ScanProfileConfig,
  presetSpider: PassiveScanSpiderConfig,
  fromDefaultsOnly = false,
): PassiveScanFormState {
  const base = formStateFromDefaults(config);
  if (fromDefaultsOnly) return base;

  return {
    ...base,
    spider: {
      ...base.spider,
      maxDepth: presetSpider.maxDepth,
      maxChildren: presetSpider.maxChildren,
      maxDurationMinutes: presetSpider.maxDurationMinutes,
      threadCount: presetSpider.threadCount,
      maxParseSizeBytes: presetSpider.maxParseSizeBytes,
    },
  };
}

export function ScanConfigDialogContent({
  step,
  config,
  formState,
  setFormState,
  errors,
  loading,
  error,
  open,
}: {
  step: Exclude<ConfigStep, "modes">;
  config: ScanProfileConfig | null;
  formState: PassiveScanFormState | null;
  setFormState: React.Dispatch<
    React.SetStateAction<PassiveScanFormState | null>
  >;
  errors: Record<string, string>;
  loading: boolean;
  error: string | null;
  open: boolean;
}) {
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Configuration unavailable</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  if (loading || !config || !formState) {
    return (
      <div className="flex items-center gap-3 py-10 text-sm text-muted-foreground">
        <Spinner /> Loading configuration…
      </div>
    );
  }

  const props = { config, formState, setFormState, errors, open };
  if (step === "discovery") return <DiscoveryConfigStep {...props} />;
  if (step === "analysis") return <AnalysisConfigStep {...props} />;
  return <ReviewConfigStep formState={formState} safety={config.safety} />;
}
