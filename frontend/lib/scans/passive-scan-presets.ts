import type { ScanConfigOverrides, SpiderConfigOverrides } from "@/lib/api/types";

/**
 * Fast / Balanced / Deep / Custom are ZAP **Spider discovery** presets, not
 * passive-scanner tuning. Every scan runs the backend `PASSIVE_SAFE_SCAN`
 * profile; these presets only send `spiderConfig` overrides (crawl depth,
 * breadth, duration, threads, parse size) via `buildSpiderOverrides`. They do
 * not change passive scanner rules or thresholds — hence "Discovery", not
 * "Passive Scan", in the labels. The `ScanConfigOverrides` return type of
 * `buildSpiderOverrides` structurally guarantees no passive-scan overrides leak.
 */

export type PassiveScanPresetId = "fast" | "balanced" | "deep";
export type PassiveScanMode = PassiveScanPresetId | "custom";

export interface PassiveScanSpiderConfig {
  maxDepth: number;
  maxChildren: number;
  maxDurationMinutes: number;
  threadCount: number;
  maxParseSizeBytes: number;
}

interface PassiveScanPreset {
  id: PassiveScanPresetId;
  name: string;
  shortName: string;
  summary: string;
  bestFor: string;
  spiderConfig: PassiveScanSpiderConfig;
}

export const DEFAULT_PASSIVE_SCAN_PRESET: PassiveScanPresetId = "balanced";

export const PASSIVE_SCAN_PRESETS = {
  fast: {
    id: "fast",
    name: "Fast Discovery",
    shortName: "Fast",
    summary: "Quick, lower-coverage ZAP Spider crawl for smoke checks.",
    bestFor: "Quick smoke test",
    spiderConfig: {
      maxDepth: 2,
      maxChildren: 20,
      maxDurationMinutes: 2,
      threadCount: 3,
      maxParseSizeBytes: 262144,
    },
  },
  balanced: {
    id: "balanced",
    name: "Balanced Discovery",
    shortName: "Balanced",
    summary: "Recommended default balance of crawl coverage and runtime.",
    bestFor: "Default recommended discovery depth",
    spiderConfig: {
      maxDepth: 5,
      maxChildren: 50,
      maxDurationMinutes: 5,
      threadCount: 5,
      maxParseSizeBytes: 524288,
    },
  },
  deep: {
    id: "deep",
    name: "Deep Discovery",
    shortName: "Deep",
    summary: "Slower ZAP Spider crawl with higher coverage on lab targets.",
    bestFor: "Larger coverage on authorized lab targets",
    spiderConfig: {
      maxDepth: 8,
      maxChildren: 100,
      maxDurationMinutes: 10,
      threadCount: 8,
      maxParseSizeBytes: 1048576,
    },
  },
} as const satisfies Record<PassiveScanPresetId, PassiveScanPreset>;

export const CUSTOM_PASSIVE_SCAN_MODE = {
  id: "custom",
  name: "Custom Discovery",
  shortName: "Custom",
  summary: "Manual ZAP Spider tuning for advanced discovery coverage.",
  bestFor: "Advanced users",
} as const;

export const PASSIVE_SCAN_SETTING_LABELS: Record<
  keyof PassiveScanSpiderConfig,
  string
> = {
  maxDepth: "Max depth",
  maxChildren: "Max children",
  maxDurationMinutes: "Max duration",
  threadCount: "Thread count",
  maxParseSizeBytes: "Max parse size",
};

export const PASSIVE_SCAN_SETTING_HELP: Record<
  keyof PassiveScanSpiderConfig,
  string
> = {
  maxDepth: "How many link levels the ZAP Spider follows from the target URL.",
  maxChildren: "Maximum child URLs the Spider explores from a single node.",
  maxDurationMinutes: "Time budget for the Spider discovery phase.",
  threadCount: "Number of Spider worker threads used during discovery.",
  maxParseSizeBytes: "Maximum response body size parsed by the Spider.",
};

export const PASSIVE_SCAN_SETTING_ORDER: Array<keyof PassiveScanSpiderConfig> = [
  "maxDepth",
  "maxChildren",
  "maxDurationMinutes",
  "threadCount",
  "maxParseSizeBytes",
];

export function buildSpiderOverrides(
  spiderConfig: PassiveScanSpiderConfig,
): ScanConfigOverrides {
  const spiderConfigOverrides: SpiderConfigOverrides = { ...spiderConfig };
  return { spiderConfig: spiderConfigOverrides };
}

/**
 * Maps a UI mode to the preset name the API expects.
 *
 * The server owns the preset definitions (see backend
 * `scan-config/discovery-presets.ts`) and records the name on the execution, so
 * a report no longer has to infer the profile from numeric spider values.
 */
export function toDiscoveryPresetId(
  mode: PassiveScanMode,
): "FAST" | "BALANCED" | "DEEP" | "CUSTOM" {
  switch (mode) {
    case "fast":
      return "FAST";
    case "balanced":
      return "BALANCED";
    case "deep":
      return "DEEP";
    default:
      return "CUSTOM";
  }
}

/** Human-readable byte size for Spider parse limits (KB / MB). */
export function formatBytes(value: number) {
  if (value >= 1024 * 1024) {
    return `${(value / (1024 * 1024)).toLocaleString(undefined, {
      maximumFractionDigits: 1,
    })} MB`;
  }
  return `${(value / 1024).toLocaleString(undefined, {
    maximumFractionDigits: 0,
  })} KB`;
}

/** Formats a single Spider setting with its natural unit for display. */
export function formatSpiderSettingValue(
  key: keyof PassiveScanSpiderConfig,
  value: number,
) {
  if (key === "maxDurationMinutes") return `${value} min`;
  if (key === "maxParseSizeBytes") return formatBytes(value);
  return value.toLocaleString();
}

