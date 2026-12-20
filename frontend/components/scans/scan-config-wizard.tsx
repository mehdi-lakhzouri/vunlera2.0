"use client";

import { AlertTriangle, Check, ShieldCheck } from "lucide-react";

import {
  CUSTOM_PASSIVE_SCAN_MODE,
  DEFAULT_PASSIVE_SCAN_PRESET,
  formatBytes,
  PASSIVE_SCAN_PRESETS,
  type PassiveScanMode,
} from "@/lib/scans/passive-scan-presets";
import { animations } from "@/lib/ui/animations";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

const SCAN_MODE_OPTIONS = [
  PASSIVE_SCAN_PRESETS.fast,
  PASSIVE_SCAN_PRESETS.balanced,
  PASSIVE_SCAN_PRESETS.deep,
  CUSTOM_PASSIVE_SCAN_MODE,
] as const;

export const SAFETY_BADGES = [
  "Active scan disabled",
  "AJAX spider disabled",
  "Scope-only enforced",
  "Subtree-only enforced",
];

export type ConfigStep = "modes" | "discovery" | "analysis" | "review";

export const WIZARD_STEPS: {
  id: ConfigStep;
  label: string;
  title: string;
  description: string;
}[] = [
  {
    id: "modes",
    label: "Mode",
    title: "Configure passive scan",
    description:
      "Pick a discovery preset, or build a custom passive scan step by step.",
  },
  {
    id: "discovery",
    label: "Discovery",
    title: "Choose discovery",
    description:
      "Set the regular Spider and opt into browser discovery only when the target needs it.",
  },
  {
    id: "analysis",
    label: "Analysis",
    title: "Tune passive analysis",
    description:
      "Control how discovered traffic becomes findings. Rule-level overrides are optional.",
  },
  {
    id: "review",
    label: "Review",
    title: "Review custom scan",
    description:
      "Confirm the effective configuration and the backend-enforced safety boundaries.",
  },
];

export function ScanConfigStepper({
  currentStepIndex,
  onStepChange,
}: {
  currentStepIndex: number;
  onStepChange: (step: ConfigStep) => void;
}) {
  const progress = ((currentStepIndex + 1) / WIZARD_STEPS.length) * 100;

  return (
    <nav aria-label="Scan configuration progress" className="space-y-2">
      <div className="flex items-center gap-2">
        <Progress
          value={progress}
          className={cn("h-1.5", animations.progressTransition)}
          aria-label={`Step ${currentStepIndex + 1} of ${WIZARD_STEPS.length}`}
        />
        <span className="shrink-0 text-[11px] font-medium tabular-nums text-muted-foreground">
          {Math.round(progress)}%
        </span>
      </div>
      <ol className="grid grid-cols-4 gap-1" aria-label="Wizard steps">
        {WIZARD_STEPS.map((item, index) => {
          const complete = index < currentStepIndex;
          const active = index === currentStepIndex;
          const available = index <= currentStepIndex;

          return (
            <li key={item.id}>
              <button
                type="button"
                disabled={!available}
                aria-current={active ? "step" : undefined}
                onClick={() => available && onStepChange(item.id)}
                className={cn(
                  "flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left text-[11px] font-medium transition-colors sm:px-2",
                  active && "bg-primary/10 text-primary",
                  complete && "text-foreground hover:bg-muted",
                  !available && "cursor-not-allowed text-muted-foreground/55",
                )}
              >
                <span
                  className={cn(
                    "flex size-4 shrink-0 items-center justify-center rounded-full border text-[9px]",
                    active &&
                      "border-primary bg-primary text-primary-foreground",
                    complete && "border-primary/30 bg-primary/10 text-primary",
                    !active && !complete && "border-border bg-background",
                  )}
                >
                  {complete ? <Check className="size-2.5" /> : index + 1}
                </span>
                <span className="truncate max-sm:sr-only">{item.label}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function PresetGrid({
  draftMode,
  onSelect,
}: {
  draftMode: PassiveScanMode;
  onSelect: (value: string) => void;
}) {
  return (
    <>
      <RadioGroup
        value={draftMode}
        onValueChange={onSelect}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
      >
        {SCAN_MODE_OPTIONS.map((mode) => {
          const preset =
            mode.id === "custom" ? null : PASSIVE_SCAN_PRESETS[mode.id];
          const selected = draftMode === mode.id;
          return (
            <Label
              key={mode.id}
              htmlFor={`scan-mode-${mode.id}`}
              className={cn(
                "flex h-full cursor-pointer flex-col gap-3 rounded-xl border bg-background p-3 text-left transition-colors hover:border-primary/40",
                selected &&
                  "border-primary bg-primary/5 ring-1 ring-primary/20",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-semibold">{mode.shortName}</p>
                    {mode.id === DEFAULT_PASSIVE_SCAN_PRESET && (
                      <Badge variant="secondary" className="text-[10px]">
                        Default
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {mode.summary}
                  </p>
                </div>
                <RadioGroupItem
                  id={`scan-mode-${mode.id}`}
                  value={mode.id}
                  className="mt-0.5 shrink-0"
                />
              </div>
              {preset ? (
                <dl className="space-y-1.5 text-xs">
                  <StatRow label="Depth" value={preset.spiderConfig.maxDepth} />
                  <StatRow
                    label="Children"
                    value={preset.spiderConfig.maxChildren}
                  />
                  <StatRow
                    label="Duration"
                    value={`${preset.spiderConfig.maxDurationMinutes} min`}
                  />
                  <StatRow
                    label="Parse"
                    value={formatBytes(preset.spiderConfig.maxParseSizeBytes)}
                  />
                </dl>
              ) : (
                <p className="text-[11px] font-medium text-primary">
                  Full passive scanner control →
                </p>
              )}
            </Label>
          );
        })}
      </RadioGroup>
      {draftMode === "deep" && (
        <Alert className="border-yellow-500/30 bg-yellow-500/10">
          <AlertTriangle className="size-4 text-yellow-700 dark:text-yellow-500" />
          <AlertTitle>Deep discovery may take longer</AlertTitle>
          <AlertDescription>
            Deep mode crawls more and runs longer. Use only on authorized
            targets.
          </AlertDescription>
        </Alert>
      )}
      <SafetyNote />
    </>
  );
}

export function WizardStepIntro({
  eyebrow,
  title,
  description,
}: {
  eyebrow: string;
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4">
      <p className="text-[11px] font-semibold tracking-wide text-primary uppercase">
        {eyebrow}
      </p>
      <p className="mt-1 text-sm font-semibold">{title}</p>
      <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
        {description}
      </p>
    </div>
  );
}

function StatRow({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-nowrap font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function SafetyNote() {
  return (
    <div className="flex items-start gap-2 rounded-xl border border-green-500/20 bg-green-500/5 p-3 text-xs leading-relaxed text-muted-foreground">
      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-green-600" />
      <p>
        Every mode is passive-only. Active scanning, the AJAX spider, and form
        submission stay disabled, and the scan cannot leave the selected scope
        subtree — these locks are enforced by backend policy.
      </p>
    </div>
  );
}
