"use client";

import * as React from "react";

import {
  AlertTriangle,
  ChevronDown,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from "lucide-react";

import { scanProfilesApi } from "@/lib/sample-data";
import type { AlertThreshold, PassiveScanner } from "@/lib/scanning/types";
import {
  effectiveScannerEnabled,
  effectiveScannerThreshold,
  formatBytes,
  PASSIVE_FIELD_META,
} from "@/lib/scans/passive-config";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import {
  ConfigSection,
  InfoHelp,
  NumberField,
  ThresholdField,
  ThresholdSelect,
} from "./scan-config-form-fields";
import type { CustomScanStepProps } from "./scan-config-discovery-step";
import { WizardStepIntro } from "./scan-config-wizard";

export function AnalysisConfigStep({
  config,
  formState,
  setFormState,
  errors,
  open,
}: CustomScanStepProps) {
  const boundaries = config.boundaries;
  const update = (patch: (state: typeof formState) => typeof formState) =>
    setFormState((state) => (state ? patch(state) : state));

  return (
    <>
      <WizardStepIntro
        eyebrow="Step 3 · Analysis"
        title="Set the finding signal"
        description="Tune passive analysis limits first. Open rule overrides only when a specific ZAP rule needs an exception."
      />
      <ConfigSection
        title="Passive scanner engine"
        desc="Controls the passive analysis that raises findings from discovered traffic."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <NumberField
            id="maxAlertsPerRule"
            meta={PASSIVE_FIELD_META.maxAlertsPerRule}
            value={formState.passive.maxAlertsPerRule}
            bound={boundaries.maxAlertsPerRule}
            error={errors.maxAlertsPerRule}
            onChange={(value) =>
              update((state) => ({
                ...state,
                passive: { ...state.passive, maxAlertsPerRule: value },
              }))
            }
          />
          <NumberField
            id="maxBodySizeInBytes"
            meta={PASSIVE_FIELD_META.maxBodySizeInBytes}
            value={formState.passive.maxBodySizeInBytes}
            bound={boundaries.maxBodySizeInBytes}
            error={errors.maxBodySizeInBytes}
            hint={formatBytes(formState.passive.maxBodySizeInBytes)}
            onChange={(value) =>
              update((state) => ({
                ...state,
                passive: { ...state.passive, maxBodySizeInBytes: value },
              }))
            }
          />
          <ThresholdField
            id="defaultAlertThreshold"
            label={PASSIVE_FIELD_META.defaultAlertThreshold.label}
            help={PASSIVE_FIELD_META.defaultAlertThreshold.help}
            value={formState.passive.defaultAlertThreshold}
            onChange={(value) =>
              update((state) => ({
                ...state,
                passive: { ...state.passive, defaultAlertThreshold: value },
              }))
            }
          />
          <NumberField
            id="passiveScanMaxWaitMinutes"
            meta={{
              label: "Passive wait",
              help: "How long the worker waits for the passive queue to drain.",
              unit: "min",
            }}
            value={formState.passiveScanMaxWaitMinutes}
            bound={boundaries.passiveScanMaxWaitMinutes}
            error={errors.passiveScanMaxWaitMinutes}
            onChange={(value) =>
              update((state) => ({
                ...state,
                passiveScanMaxWaitMinutes: value,
              }))
            }
          />
        </div>
      </ConfigSection>
      <ScannerRuleOverrides
        formState={formState}
        setFormState={setFormState}
        open={open}
      />
    </>
  );
}

function ScannerRuleOverrides({
  formState,
  setFormState,
  open,
}: Pick<CustomScanStepProps, "formState" | "setFormState"> & {
  open: boolean;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [scanners, setScanners] = React.useState<PassiveScanner[] | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");

  const load = React.useCallback(() => {
    setLoading(true);
    setError(null);
    scanProfilesApi
      .passiveScanners()
      .then(({ data }) => setScanners(data))
      .catch(() =>
        setError("ZAP is unreachable — scanner list unavailable right now."),
      )
      .finally(() => setLoading(false));
  }, []);

  React.useEffect(() => {
    if (expanded && open && scanners === null && !loading && !error) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- lazy fetch on expand
      void load();
    }
  }, [expanded, open, scanners, loading, error, load]);

  const setEdit = (
    id: string,
    patch: { enabled?: boolean; alertThreshold?: AlertThreshold },
  ) =>
    setFormState((state) => {
      if (!state) return state;
      const next = { ...state.scannerEdits[id], ...patch };
      return { ...state, scannerEdits: { ...state.scannerEdits, [id]: next } };
    });

  const filtered = (scanners ?? []).filter(
    (scanner) =>
      scanner.name.toLowerCase().includes(query.toLowerCase()) ||
      scanner.id.includes(query),
  );
  const editedCount = Object.keys(formState.scannerEdits).length;

  return (
    <div
      className={cn(
        "rounded-2xl border bg-muted/10 transition-[background-color,border-color,box-shadow]",
        expanded
          ? "border-primary/40 bg-primary/5 shadow-sm"
          : "hover:border-primary/30 hover:bg-muted/20",
      )}
    >
      <div className="flex items-stretch">
        <button
          type="button"
          id="passive-rule-overrides-trigger"
          aria-controls="passive-rule-overrides-panel"
          aria-expanded={expanded}
          className="group flex min-w-0 flex-1 items-center justify-between gap-3 rounded-l-2xl p-4 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/30"
          onClick={() => setExpanded((value) => !value)}
        >
          <div className="flex min-w-0 items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl border bg-background text-muted-foreground transition-colors",
                "group-hover:border-primary/40 group-hover:text-primary",
                expanded && "border-primary/40 text-primary",
              )}
            >
              <SlidersHorizontal className="size-4" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold">Passive rule overrides</p>
              <p className="text-xs text-muted-foreground">
                Enable/disable individual ZAP passive rules or set a per-rule
                threshold. Optional.
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Badge variant="outline" className="text-[11px]">
              {editedCount > 0 ? `${editedCount} overridden` : "Optional"}
            </Badge>
            <ChevronDown
              className={cn(
                "size-4 text-muted-foreground transition-transform",
                expanded && "rotate-180 text-primary",
              )}
            />
          </div>
        </button>
        <div className="flex items-center border-l px-4">
          <InfoHelp label="Passive rule overrides">
            Individual ZAP passive scanner rules can be enabled, disabled, or
            given a threshold that overrides the global default for this scan.
          </InfoHelp>
        </div>
      </div>
      {expanded && (
        <div
          id="passive-rule-overrides-panel"
          role="region"
          aria-labelledby="passive-rule-overrides-trigger"
          className="border-t p-4"
        >
          {error ? (
            <Alert>
              <AlertTriangle className="size-4" />
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{error}</span>
                <Button variant="outline" size="sm" onClick={load}>
                  <RefreshCw className="size-3.5" /> Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : loading || scanners === null ? (
            <div className="flex items-center gap-3 py-6 text-sm text-muted-foreground">
              <Spinner /> Loading ZAP passive rules…
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search rules by name or id…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="h-9 rounded-xl border-border/60 bg-background pl-8 hover:border-primary/30"
                />
              </div>
              <ScrollArea className="max-h-64 overflow-auto rounded-xl border bg-background">
                <ul className="divide-y">
                  {filtered.map((scanner) => (
                    <li
                      key={scanner.id}
                      className="grid gap-3 px-3 py-3 transition-colors hover:bg-muted/40 focus-within:bg-muted/40 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm">{scanner.name}</p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Badge variant="outline" className="h-4 text-[10px]">
                            #{scanner.id}
                          </Badge>
                          {scanner.quality && (
                            <Badge
                              variant="secondary"
                              className="h-4 text-[10px]"
                            >
                              {scanner.quality}
                            </Badge>
                          )}
                          <span className="text-[11px] text-muted-foreground">
                            Default {scanner.alertThreshold}
                          </span>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <ThresholdSelect
                          value={
                            effectiveScannerThreshold(
                              scanner,
                              formState,
                            ) as AlertThreshold
                          }
                          onChange={(value) =>
                            setEdit(scanner.id, { alertThreshold: value })
                          }
                          ariaLabel={`Alert threshold for ${scanner.name}`}
                          compact
                        />
                        <Switch
                          checked={effectiveScannerEnabled(scanner, formState)}
                          onCheckedChange={(value) =>
                            setEdit(scanner.id, { enabled: value })
                          }
                          className="cursor-pointer"
                          aria-label={`Toggle ${scanner.name}`}
                        />
                      </div>
                    </li>
                  ))}
                  {filtered.length === 0 && (
                    <li className="px-3 py-6 text-center text-sm text-muted-foreground">
                      No rules match “{query}”.
                    </li>
                  )}
                </ul>
              </ScrollArea>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
