"use client";

import { Lock, ShieldCheck } from "lucide-react";

import type { ScanProfileConfig } from "@/lib/scanning/types";
import {
  computeEffectivePreview,
  formatBytes,
  SAFETY_INVARIANT_LABELS,
  type PassiveScanFormState,
} from "@/lib/scans/passive-config";
import { Badge } from "@/components/ui/badge";
import { HelpLabel, PreviewStat } from "./scan-config-form-fields";
import { WizardStepIntro } from "./scan-config-wizard";

const SAFETY_INVARIANT_HELP: Record<string, string> = {
  scanOnlyInScope:
    "Keeps passive analysis limited to URLs that belong to the approved scan scope.",
  recurse:
    "Allows the Spider to follow discovered in-scope links instead of checking only the start URL.",
  subtreeOnly:
    "Keeps discovery under the selected target path so sibling sections are not crawled.",
  processForms:
    "Prevents the Spider from filling or submitting forms during discovery.",
  postForms: "Blocks form POST requests so crawling stays observation-focused.",
  activeScanEnabled:
    "Keeps attack-style active checks disabled; findings come from passive analysis only.",
  ajaxSpiderEnabled:
    "Keeps the browser-based AJAX Spider disabled; discovery uses the standard ZAP Spider.",
};

export function ReviewConfigStep({
  formState,
  safety,
}: {
  formState: PassiveScanFormState;
  safety: ScanProfileConfig["safety"];
}) {
  return (
    <>
      <WizardStepIntro
        eyebrow="Step 4 · Review"
        title="Confirm what will run"
        description="The preview contains your custom values. Safety controls below are enforced by the backend on every scan."
      />
      <PreviewSection formState={formState} />
      <SafetySection safety={safety} />
    </>
  );
}

function SafetySection({ safety }: { safety: ScanProfileConfig["safety"] }) {
  return (
    <div className="rounded-2xl border border-green-500/20 bg-green-500/5 p-4">
      <div className="mb-3 flex items-center gap-2">
        <ShieldCheck className="size-4 text-green-600" />
        <HelpLabel
          label="Safety invariants (locked)"
          help="Backend-enforced scan guardrails. They are shown here for transparency and cannot be changed from this dialog."
          textClassName="text-sm font-semibold"
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {SAFETY_INVARIANT_LABELS.map(({ key, label }) => (
          <div
            key={key}
            className="flex items-center gap-2 rounded-lg border bg-background px-3 py-2 text-xs"
          >
            <Lock className="size-3.5 text-muted-foreground" />
            <span className="min-w-0 flex-1">
              <HelpLabel
                label={label}
                help={
                  SAFETY_INVARIANT_HELP[key] ??
                  "Backend-enforced safety setting."
                }
                textClassName="text-xs font-medium"
              />
            </span>
            <Badge variant="outline" className="text-[10px]">
              Enforced
            </Badge>
          </div>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-muted-foreground">
        These are forced by backend policy on every scan and cannot be changed
        from the UI. Reported by the backend: activeScan=
        {String(safety.activeScanEnabled)}, scopeOnly=
        {String(safety.scanOnlyInScope)}.
      </p>
    </div>
  );
}

function PreviewSection({ formState }: { formState: PassiveScanFormState }) {
  const preview = computeEffectivePreview(formState);
  return (
    <div className="space-y-3 rounded-2xl border bg-muted/10 p-4">
      <div className="flex items-center gap-2">
        <HelpLabel
          label="Effective config preview"
          help="Shows the custom values that will be sent after this dialog applies the backend safety locks."
          textClassName="text-sm font-semibold"
        />
        <Badge variant="outline" className="text-[11px]">
          What will run
        </Badge>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <PreviewStat label="Depth" value={preview.spider.maxDepth} />
        <PreviewStat label="Children" value={preview.spider.maxChildren} />
        <PreviewStat
          label="Duration"
          value={`${preview.spider.maxDurationMinutes} min`}
        />
        <PreviewStat
          label="Max alerts/rule"
          value={preview.passiveScan.maxAlertsPerRule}
        />
        <PreviewStat
          label="Body limit"
          value={formatBytes(preview.passiveScan.maxBodySizeInBytes)}
        />
        <PreviewStat
          label="Default threshold"
          value={preview.passiveScan.defaultAlertThreshold}
        />
        <PreviewStat
          label="Passive wait"
          value={`${preview.passiveScanMaxWaitMinutes} min`}
        />
        <PreviewStat
          label="Cookies"
          value={preview.spider.acceptCookies ? "accept" : "ignore"}
        />
        <PreviewStat
          label="Rule overrides"
          value={preview.passiveScan.scannerOverrides}
        />
      </div>
    </div>
  );
}
